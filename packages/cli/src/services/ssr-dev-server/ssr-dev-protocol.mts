// The contract between the parts of the development SSR server:
// - the dev server itself (ssr-dev-server.mts): compiles the app, owns its
//   port, and forwards requests to the render process of the latest build;
// - each render process: the production server (../ssr-server/ssr-server.mts),
//   started by the dev server for one build (see ../ssr-server/ssr-dev-render.mts);
// - the browsers, which reload once a newer build is served;
// - the dev servers of other apps, which follow this one's builds when their
//   code loads this app's output at runtime (a Module Federation host
//   following its remotes);
// - the bundler, which names those other dev servers (the "upstreams").
// Side-effect free: the dev server and the render processes both import it.

/** Server-sent events: `build` (this server's compilation) and `server` (what it serves). */
const SSR_DEV__EVENTS_PATH = '/__mainset__/dev/events';

/** The browser script that reloads the page once the server serves a newer build. */
const SSR_DEV__CLIENT_PATH = '/__mainset__/dev/client.js';

/**
 * Set by the dev server in a render process's environment: the id of the
 * build it serves. Its presence makes ssr-server.mts run behind the dev server.
 */
const SSR_DEV__GENERATION_ENV = 'MS_CLI__SSR_DEV__GENERATION';

/**
 * Set by the dev server while it compiles: the file name a bundler plugin
 * writes next to the compiled SSR config ({SSRDevUpstreams}), naming the dev
 * servers whose output this server's code loads at runtime.
 * NOTE: an environment variable, not an import: the CLI and the bundler are
 * versioned apart, and either side without it means "no upstreams", never a
 * crash. (The same convention as {MS_CLI__WEBPACK_SERVE_MODE}.)
 */
const SSR_DEV__UPSTREAMS_FILENAME_ENV = 'MS_CLI__SSR_DEV__UPSTREAMS_FILENAME';
const SSR_DEV__UPSTREAMS_FILENAME = 'ssr-server.dev-upstreams.json';

interface SSRDevUpstream {
  /** For logs, e.g. the Module Federation remote's name. */
  name: string;
  /**
   * A file the upstream's dev server serves (e.g. a remote's
   * `ssr-remoteEntry.js`): its origin is the dev server to follow.
   */
  url: string;
}

interface SSRDevUpstreams {
  upstreams: SSRDevUpstream[];
}

/**
 * `build` event: this server's own compilation — what the dev servers of
 * other apps follow. `hash` changes with any change to the output.
 */
type SSRDevBuildEvent =
  | { phase: 'building' }
  | { phase: 'built'; hash: string }
  | { phase: 'failed'; message: string };

/**
 * `server` event: what this server renders — what browsers follow.
 * `generation` names the render process serving the pages; a page rendered by
 * another one is stale.
 */
interface SSRDevServerEvent {
  phase: 'building' | 'ready' | 'failed';
  generation: string | null;
  message?: string;
}

/** Render process → dev server, over the IPC channel, once it accepts requests. */
interface SSRDevRenderListeningMessage {
  type: 'listening';
  /** Where the render process listens (loopback, a free port). */
  port: number;
  /** The port the app's config asks for: the dev server listens there instead. */
  listenPort: number;
  /** The address the app's config asks for. Default: every address. */
  listenHost?: string | undefined;
}

const isSSRDevRenderListeningMessage = (
  message: unknown,
): message is SSRDevRenderListeningMessage =>
  typeof message === 'object' &&
  message !== null &&
  (message as SSRDevRenderListeningMessage).type === 'listening' &&
  typeof (message as SSRDevRenderListeningMessage).port === 'number' &&
  typeof (message as SSRDevRenderListeningMessage).listenPort === 'number';

/** Where a render process opens the inspector (`--inspect` of the dev server). */
interface SSRDevInspectAddress {
  host: string;
  port: number;
}

/**
 * Dev server → render process, over the IPC channel: open the inspector. Sent
 * to the render process that serves, once the one before it (which held the
 * port) has exited.
 */
interface SSRDevRenderInspectMessage extends SSRDevInspectAddress {
  type: 'inspect';
}

const isSSRDevRenderInspectMessage = (
  message: unknown,
): message is SSRDevRenderInspectMessage =>
  typeof message === 'object' &&
  message !== null &&
  (message as SSRDevRenderInspectMessage).type === 'inspect' &&
  typeof (message as SSRDevRenderInspectMessage).host === 'string' &&
  typeof (message as SSRDevRenderInspectMessage).port === 'number';

/** The tag that loads the reload script into a page rendered by {generation}. */
const createSSRDevClientTag = (generation: string) =>
  `<script src="${SSR_DEV__CLIENT_PATH}" data-generation="${generation}" defer></script>`;

export {
  createSSRDevClientTag,
  isSSRDevRenderInspectMessage,
  isSSRDevRenderListeningMessage,
  SSR_DEV__CLIENT_PATH,
  SSR_DEV__EVENTS_PATH,
  SSR_DEV__GENERATION_ENV,
  SSR_DEV__UPSTREAMS_FILENAME,
  SSR_DEV__UPSTREAMS_FILENAME_ENV,
};
export type {
  SSRDevBuildEvent,
  SSRDevInspectAddress,
  SSRDevRenderInspectMessage,
  SSRDevRenderListeningMessage,
  SSRDevServerEvent,
  SSRDevUpstream,
  SSRDevUpstreams,
};
