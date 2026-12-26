import express, { type Express } from 'express';
import type { Options } from 'http-proxy-middleware';
import { createProxyMiddleware } from 'http-proxy-middleware';
import type { AddressInfo, ListenOptions } from 'net';
import path from 'path';
import { pathToFileURL } from 'url';

import { getActiveProxyRules, runtimePathById } from '../../runtime/index.mjs';
import { consoleColorize } from '../../utils/console-colorize.mjs';
import defaultExpressConfig from './express-base-app.config.json' with { type: 'json' };

// NOTE: the defaults every {serveStatics} entry is completed with — the JSON
// holds exactly one, which {noUncheckedIndexedAccess} can't know
const [defaultServeStaticConfig] = defaultExpressConfig.serveStatics as [
  (typeof defaultExpressConfig.serveStatics)[number],
];

interface ServeStaticConfig {
  rootPath?: string; // Path to the directory containing static files
  publicPath?: string; // URL path to serve static files from
  /**
   * A client-routed app: a page URL that matches no file gets
   * `<rootPath>/index.html` — as webpack-dev-server's option of the same name
   * does in development — so a deep link or a reload opens the app instead of
   * a 404. Page URLs only: a request that doesn't accept HTML, or whose last
   * segment has a file extension (a missing `/js/main.js`), still 404s.
   * @default true — inert for an SSR app, whose build has no index.html
   */
  historyApiFallback?: boolean;
}

interface ExpressBaseAppConfig {
  listenPort?: number | undefined;
  serveStatics?: ServeStaticConfig[] | undefined;
  /**
   * http-proxy-middleware's options, one rule each: its {pathFilter} picks the
   * requests, which are forwarded with their path as it is ({pathRewrite}
   * changes it). @mainset/bundler-webpack's dev server reads the same
   * `config/proxy.config.mjs`.
   */
  proxyConfigByPath?: Record<string, Options> | undefined;
}

interface StartListeningOptions {
  /** Instead of {listenPort}: e.g. `0`, any free port. */
  port?: number;
  /** Only this address, e.g. `127.0.0.1`. Default: every address. */
  hostname?: string;
  /** Instead of the "listening at" log line. */
  onListening?: (address: AddressInfo) => void;
}

class ExpressBaseApp {
  // ========== Public ==========
  readonly app: Express;
  /** The port the app's config asks for. */
  readonly listenPort: number;

  // ========== Constructor ==========
  constructor(customExpressConfig: Partial<ExpressBaseAppConfig> = {}) {
    const {
      listenPort = defaultExpressConfig.listenPort,
      serveStatics = defaultExpressConfig.serveStatics,
      proxyConfigByPath,
    } = customExpressConfig;

    this.listenPort = listenPort;

    this.app = express();
    // NOTE: tells nobody but an attacker what runs here
    this.app.disable('x-powered-by');

    this.appUseStatic({
      serveStatics,
    });

    this.appUseProxyMiddleware({
      proxyConfigByPath,
    });

    // NOTE: last — only what no file and no proxy rule answered
    this.appUseHistoryApiFallback({
      serveStatics,
    });

    this.startListening = this.startListening.bind(this);
  }

  // ========== Private ==========
  // NOTE: no CORS middleware, in any mode — nothing this server answers is
  // meant to be read by scripts on other origins. A browser does need CORS
  // for some cross-origin files (fonts, anything `fetch`ed), which is what a
  // module-federation host on :3000 loading a remote's files from :3001 runs
  // into: forward the remote's files through the host's own origin with a
  // `proxyConfigByPath` entry instead, so they are same-origin. Deployed, the
  // CDN serving the files sends its own CORS headers.
  private appUseStatic({
    serveStatics,
  }: Pick<ExpressBaseAppConfig, 'serveStatics'>) {
    serveStatics?.forEach((customServeStaticConfig) => {
      const serveStaticConfig = {
        ...defaultServeStaticConfig,
        ...customServeStaticConfig,
      };

      this.app.use(
        serveStaticConfig.publicPath,
        express.static(serveStaticConfig.rootPath),
      );
    });
  }

  // NOTE: not mounted at a path (`app.use(proxyPath, …)`): Express strips a
  // mount path from the request, so a rule forwarded `/landing/js/main.js` as
  // `/js/main.js`, while webpack-dev-server, reading the same config, forwards
  // it whole. Each rule's {pathFilter} picks its requests in both servers.
  private appUseProxyMiddleware({
    proxyConfigByPath = {},
  }: Pick<ExpressBaseAppConfig, 'proxyConfigByPath'>) {
    getActiveProxyRules(proxyConfigByPath).forEach((proxyConfig) => {
      this.app.use(createProxyMiddleware(proxyConfig));
    });
  }

  private appUseHistoryApiFallback({
    serveStatics,
  }: Pick<ExpressBaseAppConfig, 'serveStatics'>) {
    serveStatics?.forEach((customServeStaticConfig) => {
      const serveStaticConfig = {
        ...defaultServeStaticConfig,
        ...customServeStaticConfig,
      };

      if (!serveStaticConfig.historyApiFallback) {
        return;
      }

      // NOTE: resolved like {express.static}'s root — from the working directory
      const indexHtmlPath = path.resolve(
        serveStaticConfig.rootPath,
        'index.html',
      );

      this.app.use(serveStaticConfig.publicPath, (req, res, next) => {
        const isPageRequest =
          (req.method === 'GET' || req.method === 'HEAD') &&
          Boolean(req.headers.accept?.includes('text/html')) &&
          // NOTE: a last segment with an extension names a file, not a route
          path.posix.extname(req.path) === '';

        if (!isPageRequest) {
          next();

          return;
        }

        res.sendFile(indexHtmlPath, (error?: Error & { status?: number }) => {
          // NOTE: a folder without an index.html (an SSR build, a second
          // `serveStatics` entry) has no page to give: the request goes on
          if (error) {
            next(error.status === 404 ? undefined : error);
          }
        });
      });
    });
  }

  // ========== Public ==========
  public startListening({
    port = this.listenPort,
    hostname,
    onListening,
  }: StartListeningOptions = {}) {
    const handleListening = async (error?: NodeJS.ErrnoException) => {
      // NOTE: Express 5 hands {listen} errors to this same callback instead of
      // throwing them. Unchecked, a server that never bound its port (e.g. a
      // second dev server for the same app) still printed "listening at" below
      // and lingered on — while requests kept hitting whichever process
      // really held the port.
      if (error) {
        console.error(
          consoleColorize(
            'BRIGHT_RED',
            `[mainset cli] Failed to listen on port ${port}:`,
          ),
          error.code === 'EADDRINUSE'
            ? `the port is already in use — is another dev server for this app still running? (${error.message})`
            : error.message,
        );

        process.exit(1);
      }

      if (onListening) {
        onListening(server.address() as AddressInfo);

        return;
      }

      // NOTE: a file URL, not a path — on Windows {import()} reads the drive
      // letter of `C:\...` as a URL scheme (ERR_UNSUPPORTED_ESM_URL_SCHEME).
      const packageJson = await import(
        pathToFileURL(path.resolve(runtimePathById.root, 'package.json')).href,
        { with: { type: 'json' } }
      );

      console.log(
        `${
          packageJson?.default?.name || 'Web App'
        } listening at http://localhost:${port}`,
      );
    };

    // NOTE: typed here: Express takes the options object as {handle: any}
    const listenOptions: ListenOptions = { port, host: hostname };
    const server = this.app.listen(listenOptions, handleListening);
  }
}

export { ExpressBaseApp };
export type { ExpressBaseAppConfig, StartListeningOptions };
