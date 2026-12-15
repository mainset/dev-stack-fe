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
import { RenderProcess, hasDroppedInspectorFlags } from './render-process.mjs';
import {
  type SSRDevBuildEvent,
  type SSRDevInspectAddress,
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
// 503): a build that long is likely stuck
const REQUEST_HOLD__TIMEOUT_MS = 30_000;

// NOTE: a render process that exits sooner than this after it started is not
// started again for the same build: it would likely exit again, in a loop (an
// error as the app starts, an unhandled rejection). The next build starts one.
const CRASH__MIN_UPTIME_MS = 10_000;

const DEFAULT_INSPECT_ADDRESS: SSRDevInspectAddress = {
  host: '127.0.0.1',
  port: 9229,
};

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
  /**
   * Debugs the SSR render code: the render process that serves opens the
   * inspector at `[host:]port` (`true`: 127.0.0.1:9229), as `node --inspect`.
   */
  inspect?: boolean | string;
}

// `node --inspect`'s forms: `port`, `host:port`, `[ipv6]:port`.
function parseInspectAddress(value: string): SSRDevInspectAddress {
  const separatorIndex = value.lastIndexOf(':');
  const host =
    separatorIndex === -1
      ? DEFAULT_INSPECT_ADDRESS.host
      : value.slice(0, separatorIndex).replace(/^\[(.*)\]$/u, '$1');
  const portText = value.slice(separatorIndex + 1);
  const port = Number(portText);

  if (!host || !/^\d+$/u.test(portText) || port < 1 || port > 65_535) {
    throw new Error(
      `--inspect expects [host:]port, e.g. 9229 or 0.0.0.0:9229: got "${value}"`,
    );
  }

  return { host, port };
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
  private readonly inspectAddress: SSRDevInspectAddress | null;
  private readonly upstreamsPath: string;
  private ownBuild: SSRDevBuildEvent = { phase: 'building' };
  private readonly upstreams = new UpstreamBuilds(() => this.update());
  private active: RenderProcess | null = null;
  // NOTE: the builds a render process is for: this app's and every upstream's
  private activeBuildKey: string | null = null;
  private startingBuildKey: string | null = null;
  // NOTE: a build its render process failed with (exited as it started, or
  // soon after): not started again until another build
  private failedStart: { buildKey: string; message: string } | null = null;
  // NOTE: the render process whose inspector is open (or about to be)
  private inspectorHolder: RenderProcess | null = null;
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

    if (typeof options.inspect === 'string') {
      this.inspectAddress = parseInspectAddress(options.inspect);
    } else {
      this.inspectAddress = options.inspect ? DEFAULT_INSPECT_ADDRESS : null;
    }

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

    if (hasDroppedInspectorFlags && !this.inspectAddress) {
      console.log(
        consoleColorize(
          'BRIGHT_YELLOW',
          `${LOG_PREFIX} The inspector debugs the dev server, not the SSR render code: for that, pass --inspect to "ms-cli web-app --exec serve".`,
        ),
      );
    }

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
      // NOTE: a new build is a new chance, even one with the same output (a
      // render process may have failed for a reason outside the code)
      this.failedStart = null;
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

  // NOTE: what a render process would be started for now; `null` while this
  // app's build isn't done (a failed build keeps the running one), or while an
  // upstream rebuilds or is likely starting (an app may load it as it
  // starts). One that stays unreachable is waited for a while only (see
  // upstream-builds.mts): the app starts without it, and again once it has
  // built. Two apps that follow each other wait that long, never for good.
  private currentBuildKey(): string | null {
    const upstreams = this.upstreams.list();

    if (
      this.ownBuild.phase !== 'built' ||
      upstreams.some(
        ({ phase }) => phase === 'building' || phase === 'connecting',
      )
    ) {
      return null;
    }

    return [
      this.ownBuild.hash,
      ...upstreams.map(({ builtHash }) => builtHash ?? 'none'),
    ].join('+');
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
      buildKey === this.failedStart?.buildKey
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
        this.failedStart = null;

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
        renderProcess.onCrash((reason) =>
          this.handleCrash(renderProcess, buildKey, reason),
        );
        previous?.retire();
        this.handOverInspector(renderProcess);

        this.listen(renderProcess.listenPort);
        this.update();
      },
      (error: Error) => {
        this.startingBuildKey = null;
        this.failStart(buildKey, `${error.message}.`);
        this.update();
      },
    );
  }

  // NOTE: why a render process failed may be an upstream it loads as it
  // starts, and no build of it yet: it starts again once there is one
  private describeStartRetry(): string {
    const unbuilt = this.upstreams
      .list()
      .filter(({ builtHash }) => builtHash === null)
      .map(({ name }) => `"${name}"`);

    return unbuilt.length
      ? `It starts again with the next build, or once ${unbuilt.join(', ')} has built (its dev server isn't reachable yet).`
      : 'It starts again with the next build.';
  }

  private handleCrash(
    renderProcess: RenderProcess,
    buildKey: string,
    reason: string,
  ) {
    if (this.active !== renderProcess) {
      return;
    }

    this.active = null;
    this.activeBuildKey = null;

    const uptimeSeconds = Math.round(renderProcess.uptimeMs / 1000);

    if (renderProcess.uptimeMs < CRASH__MIN_UPTIME_MS) {
      this.failStart(
        buildKey,
        `The SSR server exited (${reason}) ${uptimeSeconds}s after it started.`,
      );
    } else {
      console.error(
        consoleColorize(
          'BRIGHT_RED',
          `${LOG_PREFIX} The SSR server exited (${reason}) after ${uptimeSeconds}s, starting it again.`,
        ),
      );
    }

    this.update();
  }

  private failStart(buildKey: string, reason: string) {
    const retry = this.describeStartRetry();

    this.failedStart = {
      buildKey,
      message: `${reason} See the terminal. ${retry}`,
    };

    console.error(
      consoleColorize('BRIGHT_RED', `${LOG_PREFIX} ${reason}`),
      retry,
    );
  }

  // NOTE: the inspector's port is held by one render process at a time: the
  // new one opens it once the previous holder has exited (a retired process
  // may finish its requests first). Debuggers reattach to the same port.
  private handOverInspector(renderProcess: RenderProcess) {
    const { inspectAddress } = this;

    if (!inspectAddress) {
      return;
    }

    const holderExited = this.inspectorHolder?.exited ?? Promise.resolve();

    holderExited.then(() => {
      // NOTE: a newer one took over meanwhile: it opens the inspector instead
      if (this.active === renderProcess) {
        this.inspectorHolder = renderProcess;
        renderProcess.openInspector(inspectAddress);
      }
    });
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
      // NOTE: an upstream that rebuilds, or whose dev server is likely
      // starting (see upstream-builds.mts)
      upstreams.some(
        ({ phase }) => phase === 'building' || phase === 'connecting',
      ) ||
      this.startingBuildKey !== null ||
      // NOTE: nothing serves, and nothing failed: one is about to start
      (!this.active && this.failedStart === null);

    if (isBuilding) {
      return { phase: 'building', generation };
    }

    if (this.failedStart !== null) {
      return { phase: 'failed', generation, message: this.failedStart.message };
    }

    const failedUpstream = upstreams.find(({ phase }) => phase === 'failed');

    if (failedUpstream) {
      return {
        phase: 'failed',
        generation,
        message: `"${failedUpstream.name}" failed to build (its previous build is still used): ${failedUpstream.message ?? 'see its terminal'}`,
      };
    }

    const unavailableUpstream = upstreams.find(
      ({ phase }) => phase === 'unavailable',
    );

    if (unavailableUpstream) {
      return {
        phase: 'failed',
        generation,
        message: `The dev server of "${unavailableUpstream.name}" is not reachable: what this app loads from it fails until it runs.`,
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
