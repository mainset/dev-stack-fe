// The development SSR server (`ms-cli web-app --exec serve`, SSR mode).
//
// - It compiles the app in this process (webpack-watch.mts), so it knows when
//   a build starts and when its files are all written.
// - For every finished build it starts the production server in a new process
//   (render-process.mts), and switches to it once it listens. The previous one
//   finishes its requests and stops.
// - It listens on the app's port itself, and forwards each request to the
//   current render process. While anything is being rebuilt, page and asset
//   requests wait for it: a refresh never shows the previous build.
// - It publishes its builds as server-sent events (dev-events.mts): browsers
//   reload once a newer build is served, and other apps' dev servers follow
//   it (upstream-builds.mts) when their code loads its output at runtime.
import fs from 'fs';
import http, { type IncomingMessage, type ServerResponse } from 'http';
import { createProxyMiddleware } from 'http-proxy-middleware';
import type { Socket } from 'net';
import path from 'path';

import { runtimePathById } from '../../runtime/index.mjs';
import { consoleColorize } from '../../utils/console-colorize.mjs';
import { DevEvents, sendDevClientScript } from './dev-events.mjs';
import { RenderProcess } from './render-process.mjs';
import {
  type SSRDevBuildEvent,
  type SSRDevServerEvent,
  type SSRDevUpstream,
  type SSRDevUpstreams,
  SSR_DEV__CLIENT_PATH,
  SSR_DEV__EVENTS_PATH,
  SSR_DEV__UPSTREAMS_FILENAME,
  SSR_DEV__UPSTREAMS_FILENAME_ENV,
  createSSRDevClientTag,
} from './ssr-dev-protocol.mjs';
import { UpstreamBuilds } from './upstream-builds.mjs';
import {
  type WebpackBuildResult,
  watchWebpackBuild,
} from './webpack-watch.mjs';

// NOTE: past this, a waiting request is served by whatever runs (or answered
// 503): a build that long is likely stuck, and two dev servers waiting on
// each other's builds (remotes of each other) must not wait forever
const REQUEST_HOLD__TIMEOUT_MS = 30_000;

const LOG_PREFIX = '[mainset cli][ssr-dev-server]';

// NOTE: the render process a request was assigned, for the proxy's {router}
const RENDER_TARGET = Symbol('renderTarget');

type RoutedRequest = IncomingMessage & { [RENDER_TARGET]?: string };

interface StartSSRDevServerOptions {
  /** The app's webpack config (SSR mode: [the SSR server, the webapp, …]). */
  webpackConfigPath: string;
  /** The production SSR server, run for each build. */
  ssrServerEntryPath: string;
  /** Where the SSR server compilation writes the app's config. */
  ssrServerConfigPath: string;
}

/** Lets requests through once it's open; until then they wait (at most {timeoutMs}). */
class RequestGate {
  private isOpen = false;
  private readonly waiting = new Set<() => void>();

  setOpen(isOpen: boolean) {
    this.isOpen = isOpen;

    if (isOpen) {
      this.waiting.forEach((release) => release());
    }
  }

  wait(timeoutMs: number): Promise<void> {
    if (this.isOpen) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      const release = () => {
        clearTimeout(timeout);
        this.waiting.delete(release);
        resolve();
      };

      const timeout = setTimeout(release, timeoutMs);

      this.waiting.add(release);
    });
  }
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/gu, (character) => `&#${character.charCodeAt(0)};`);

// NOTE: a page instead of the app's while no render process runs; it reloads
// by itself once one does
function sendStatusPage(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(
    `<!doctype html><html><head><meta charset="utf-8"><title>${status} — mainset dev server</title></head><body><pre>${escapeHtml(message)}</pre>${createSSRDevClientTag('')}</body></html>`,
  );
}

function readAppName(): string {
  try {
    return (
      JSON.parse(
        fs.readFileSync(
          path.join(runtimePathById.root, 'package.json'),
          'utf8',
        ),
      ).name || 'Web App'
    );
  } catch {
    return 'Web App';
  }
}

class SSRDevServer {
  private readonly options: StartSSRDevServerOptions;
  private readonly upstreamsPath: string;
  private ownBuild: SSRDevBuildEvent = { phase: 'building' };
  private readonly upstreams = new UpstreamBuilds(() => this.update());
  private active: RenderProcess | null = null;
  // NOTE: the builds a render process is for: this app's and every upstream's
  private activeBuildKey: string | null = null;
  private startingBuildKey: string | null = null;
  private failedBuildKey: string | null = null;
  private readonly events = new DevEvents();
  private readonly gate = new RequestGate();
  private readonly server = http.createServer((req, res) => {
    this.handleRequest(req, res).catch((error: unknown) => {
      console.error(`${LOG_PREFIX} Request failed:`, error);

      if (res.headersSent) {
        res.destroy();
      } else {
        sendStatusPage(res, 500, String(error));
      }
    });
  });
  private listeningPort: number | null = null;
  private readonly proxy = createProxyMiddleware<RoutedRequest, ServerResponse>(
    {
      router: (req) => req[RENDER_TARGET],
      // NOTE: as any proxy in front of the app: the render process sees the
      // client's address, and its {trust proxy} (loopback) accepts it
      xfwd: true,
    },
  );

  constructor(options: StartSSRDevServerOptions) {
    this.options = options;
    this.upstreamsPath = path.join(
      path.dirname(options.ssrServerConfigPath),
      SSR_DEV__UPSTREAMS_FILENAME,
    );

    this.server.on('upgrade', (req: RoutedRequest, socket, head) => {
      const { active } = this;

      if (!active) {
        socket.destroy();

        return;
      }

      active.track(socket);
      req[RENDER_TARGET] = active.target;
      // NOTE: typed as any Duplex, an HTTP server's upgrade is a net.Socket
      this.proxy.upgrade(req, socket as Socket, head);
    });
  }

  async start() {
    // NOTE: written by the bundler during this run; one from a previous run
    // could name upstreams the app no longer has
    fs.rmSync(this.upstreamsPath, { force: true });
    process.env[SSR_DEV__UPSTREAMS_FILENAME_ENV] = SSR_DEV__UPSTREAMS_FILENAME;

    await watchWebpackBuild(this.options.webpackConfigPath, {
      onInvalid: () => {
        this.ownBuild = { phase: 'building' };
        this.update();
      },
      onDone: (result) => this.handleBuildDone(result),
    });
  }

  // ========== Builds ==========

  private handleBuildDone(result: WebpackBuildResult) {
    if (result.status === 'failed') {
      this.ownBuild = { phase: 'failed', message: result.message };
    } else {
      this.ownBuild = { phase: 'built', hash: result.hash };
      this.upstreams.follow(this.readUpstreams());
    }

    this.update();
  }

  private readUpstreams(): SSRDevUpstream[] {
    try {
      const { upstreams }: Partial<SSRDevUpstreams> = JSON.parse(
        fs.readFileSync(this.upstreamsPath, 'utf8'),
      );

      return Array.isArray(upstreams) ? upstreams : [];
    } catch {
      // NOTE: no file: the app loads nothing from other dev servers
      return [];
    }
  }

  // NOTE: what a render process would be started for now; `null` while
  // something it needs isn't built yet. A failed build keeps the running one.
  private currentBuildKey(): string | null {
    if (this.ownBuild.phase !== 'built') {
      return null;
    }

    const upstreamHashes: string[] = [];

    for (const upstream of this.upstreams.list()) {
      if (upstream.phase === 'building' || upstream.builtHash === null) {
        return null;
      }

      upstreamHashes.push(upstream.builtHash);
    }

    return [this.ownBuild.hash, ...upstreamHashes].join('+');
  }

  // ========== Render processes ==========

  private startRenderProcessIfNeeded() {
    const buildKey = this.currentBuildKey();

    if (
      !buildKey ||
      // NOTE: one start at a time; once it settles, the latest build is
      // compared again
      this.startingBuildKey !== null ||
      buildKey === this.activeBuildKey ||
      buildKey === this.failedBuildKey
    ) {
      return;
    }

    this.startingBuildKey = buildKey;

    RenderProcess.start({
      ssrServerEntryPath: this.options.ssrServerEntryPath,
      ssrServerConfigPath: this.options.ssrServerConfigPath,
    }).then(
      (renderProcess) => {
        this.startingBuildKey = null;
        this.failedBuildKey = null;

        // NOTE: a newer build finished while it started: skip it, unless
        // nothing else serves
        const latestBuildKey = this.currentBuildKey();

        if (this.active && latestBuildKey && latestBuildKey !== buildKey) {
          renderProcess.retire();
          this.update();

          return;
        }

        const previous = this.active;

        this.active = renderProcess;
        this.activeBuildKey = buildKey;
        renderProcess.onCrash((code) => this.handleCrash(renderProcess, code));
        previous?.retire();

        this.listen(renderProcess.listenPort);
        this.update();
      },
      (error: Error) => {
        this.startingBuildKey = null;
        this.failedBuildKey = buildKey;

        console.error(
          consoleColorize('BRIGHT_RED', `${LOG_PREFIX} ${error.message}.`),
          'Waiting for the next change.',
        );
        this.update();
      },
    );
  }

  private handleCrash(renderProcess: RenderProcess, code: number | null) {
    if (this.active !== renderProcess) {
      return;
    }

    console.error(
      consoleColorize(
        'BRIGHT_RED',
        `${LOG_PREFIX} The SSR server exited (code ${code}), starting it again.`,
      ),
    );

    // NOTE: started again for the same build: if it can't even start, that
    // build is marked failed and the next change is waited for
    this.active = null;
    this.activeBuildKey = null;
    this.update();
  }

  // ========== State ==========

  // NOTE: called on every change: publishes the build, starts a render process
  // when one is due, then publishes what is served and lets requests through
  // unless something is being rebuilt
  private update() {
    this.events.publish('build', this.ownBuild);
    this.startRenderProcessIfNeeded();

    const serverEvent = this.describeServer();

    this.events.publish('server', serverEvent);
    this.gate.setOpen(serverEvent.phase !== 'building');
  }

  private describeServer(): SSRDevServerEvent {
    const generation = this.active?.generation ?? null;
    const upstreams = this.upstreams.list();

    if (this.ownBuild.phase === 'failed') {
      return { phase: 'failed', generation, message: this.ownBuild.message };
    }

    const isBuilding =
      this.ownBuild.phase === 'building' ||
      upstreams.some(({ phase }) => phase === 'building') ||
      this.startingBuildKey !== null ||
      // NOTE: nothing serves yet, and nothing failed: an upstream's first
      // build is awaited
      (!this.active && this.failedBuildKey === null);

    if (isBuilding) {
      return { phase: 'building', generation };
    }

    if (this.failedBuildKey !== null) {
      return {
        phase: 'failed',
        generation,
        message:
          'The SSR server failed to start with the latest build: see the terminal.',
      };
    }

    const failedUpstream = upstreams.find(({ phase }) => phase === 'failed');

    if (failedUpstream) {
      return {
        phase: 'failed',
        generation,
        message: `"${failedUpstream.name}" failed to build (its previous build is still used): ${failedUpstream.message ?? 'see its terminal'}`,
      };
    }

    return { phase: 'ready', generation };
  }

  // ========== HTTP ==========

  private listen(listenPort: number) {
    if (this.listeningPort !== null) {
      if (listenPort !== this.listeningPort) {
        console.warn(
          consoleColorize(
            'BRIGHT_YELLOW',
            `${LOG_PREFIX} The app now asks for port ${listenPort}: restart the dev server to move from ${this.listeningPort}.`,
          ),
        );
      }

      return;
    }

    this.listeningPort = listenPort;

    this.server
      .on('error', (error: NodeJS.ErrnoException) => {
        if (this.server.listening) {
          console.error(`${LOG_PREFIX} Server error:`, error);

          return;
        }

        console.error(
          consoleColorize(
            'BRIGHT_RED',
            `[mainset cli] Failed to listen on port ${listenPort}:`,
          ),
          error.code === 'EADDRINUSE'
            ? `the port is already in use — is another dev server for this app still running? (${error.message})`
            : error.message,
        );

        process.exit(1);
      })
      .listen(listenPort, () => {
        console.log(
          `${readAppName()} listening at http://localhost:${listenPort}`,
        );
      });
  }

  private async handleRequest(req: RoutedRequest, res: ServerResponse) {
    const pathname = req.url?.split('?')[0];

    if (pathname === SSR_DEV__EVENTS_PATH) {
      this.events.subscribe(req, res);

      return;
    }

    if (pathname === SSR_DEV__CLIENT_PATH) {
      sendDevClientScript(res);

      return;
    }

    // NOTE: pages and their files wait for a build in progress. Other methods
    // (an API call proxied by the app) go through: they don't depend on it.
    if (req.method === 'GET' || req.method === 'HEAD') {
      await this.gate.wait(REQUEST_HOLD__TIMEOUT_MS);

      if (req.destroyed) {
        return;
      }
    }

    const { active } = this;

    if (!active) {
      const server = this.describeServer();

      sendStatusPage(
        res,
        503,
        server.message ??
          'The SSR server is starting: this page reloads once it is ready.',
      );

      return;
    }

    active.track(res);
    req[RENDER_TARGET] = active.target;

    await this.proxy(req, res, (error?: unknown) => {
      // NOTE: the proxy has answered already (502) when it reports an error
      if (error && !res.headersSent) {
        sendStatusPage(res, 502, String(error));
      }
    });
  }
}

async function startSSRDevServer(options: StartSSRDevServerOptions) {
  await new SSRDevServer(options).start();
}

export { startSSRDevServer };
export type { StartSSRDevServerOptions };
