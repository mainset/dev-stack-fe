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
import type { AddressInfo, Socket } from 'net';
import path from 'path';

import { runtimePathById } from '../../runtime/index.mjs';
import { consoleColorize } from '../../utils/console-colorize.mjs';
import { escapeHtml } from '../../utils/escape-html.mjs';
import { DevEvents, sendDevClientScript } from './dev-events.mjs';
import { InspectorHandover } from './inspector-handover.mjs';
import { RenderProcess, hasDroppedInspectorFlags } from './render-process.mjs';
import { RequestGate } from './request-gate.mjs';
import {
  type SSRDevBuildEvent,
  type SSRDevUpstream,
  type SSRDevUpstreams,
  SSR_DEV__CLIENT_PATH,
  SSR_DEV__EVENTS_PATH,
  SSR_DEV__UPSTREAMS_FILENAME,
  SSR_DEV__UPSTREAMS_FILENAME_ENV,
  createSSRDevClientTag,
} from './ssr-dev-protocol.mjs';
import {
  type FailedStart,
  type SSRDevState,
  buildKeyToStart,
  decideAfterCrash,
  describeServer,
  describeStartRetry,
  isStartedProcessCurrent,
  parseInspectAddress,
} from './ssr-dev-state.mjs';
import { UpstreamBuilds } from './upstream-builds.mjs';
import {
  type WebpackBuildResult,
  watchWebpackBuild,
} from './webpack-watch.mjs';

// NOTE: past this, a waiting request is served by whatever runs (or answered
// 503): a build that long is likely stuck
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
  /**
   * Debugs the SSR render code: the render process that serves opens the
   * inspector at `[host:]port` (`true`: 127.0.0.1:9229), as `node --inspect`.
   */
  inspect?: boolean | string;
}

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
  // NOTE: exited as it started, or soon after: see {decideAfterCrash}
  private failedStart: FailedStart | null = null;
  private readonly inspector: InspectorHandover<RenderProcess> | null;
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
      router(req) {
        const target = req[RENDER_TARGET];

        // NOTE: set on every request right before it is proxied (see
        // {handleRequest} and the `upgrade` listener)
        if (!target) {
          throw new Error(
            '[mainset cli][ssr-dev-server] proxied without a render target',
          );
        }

        return target;
      },
      // NOTE: as any proxy in front of the app: the render process sees the
      // client's address, and its {trust proxy} (loopback) accepts it
      xfwd: true,
    },
  );

  constructor(options: StartSSRDevServerOptions) {
    this.options = options;

    const inspectAddress = parseInspectAddress(options.inspect);

    this.inspector =
      inspectAddress &&
      new InspectorHandover(
        inspectAddress,
        (renderProcess) => this.active === renderProcess,
      );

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

    if (hasDroppedInspectorFlags && !this.inspector) {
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

  // NOTE: everything the decisions of ssr-dev-state.mts depend on
  private get state(): SSRDevState {
    return {
      ownBuild: this.ownBuild,
      upstreams: this.upstreams.list(),
      activeGeneration: this.active?.generation ?? null,
      activeBuildKey: this.activeBuildKey,
      startingBuildKey: this.startingBuildKey,
      failedStart: this.failedStart,
    };
  }

  // ========== Render processes ==========

  private startRenderProcessIfNeeded() {
    const buildKey = buildKeyToStart(this.state);

    if (!buildKey) {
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
        if (!isStartedProcessCurrent(this.state, buildKey)) {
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
        this.inspector?.handOver(renderProcess);

        this.listen(renderProcess);
        this.update();
      },
      (error: Error) => {
        this.startingBuildKey = null;
        this.failStart(buildKey, `${error.message}.`);
        this.update();
      },
    );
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

    if (decideAfterCrash(renderProcess.uptimeMs) === 'fail') {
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
    const retry = describeStartRetry(this.upstreams.list());

    this.failedStart = {
      buildKey,
      message: `${reason} See the terminal. ${retry}`,
    };

    console.error(
      consoleColorize('BRIGHT_RED', `${LOG_PREFIX} ${reason}`),
      retry,
    );
  }

  // ========== State ==========

  // NOTE: called on every change: publishes the build, starts a render process
  // when one is due, then publishes what is served and lets requests through
  // unless something is being rebuilt
  private update() {
    this.events.publish('build', this.ownBuild);
    this.startRenderProcessIfNeeded();

    const serverEvent = describeServer(this.state);

    this.events.publish('server', serverEvent);
    this.gate.setOpen(serverEvent.phase !== 'building');
  }

  // ========== HTTP ==========

  private listen({ listenPort, listenHost }: RenderProcess) {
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
      .listen({ port: listenPort, host: listenHost }, () => {
        const { port } = this.server.address() as AddressInfo;

        console.log(
          `${readAppName()} listening at http://${listenHost ?? 'localhost'}:${port}`,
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
      const server = describeServer(this.state);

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
