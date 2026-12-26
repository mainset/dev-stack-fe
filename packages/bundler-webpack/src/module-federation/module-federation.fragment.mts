import { runtimePathById } from '@mainset/cli/runtime';
import { ModuleFederationPlugin } from '@module-federation/enhanced/webpack';
import fs from 'fs';
import path from 'path';
import type { Compiler, Configuration } from 'webpack';
import { merge } from 'webpack-merge';

import { generateSsrServerEnvBasedConfig } from '../webpack-config/ssr-server.generator.mjs';
import { BrowserOnlyRemotesPlugin } from './browser-only-remotes.plugin.mjs';
import {
  NODE_FEDERATION_RUNTIME_PLUGIN_PATH,
  NodeFederationPlugin,
  StreamingTargetPlugin,
} from './module-federation-node.mjs';
import {
  ASYNC_STARTUP__MODULE_FEDERATION_CONFIG_CHUNK,
  REMOTE_ENTRY_FILENAME__SSR,
  REMOTE_ENTRY_FILENAME__WEBAPP,
  SSR_SCRIPTS_FILENAME,
  SSR_STYLESHEETS_FILENAME,
  TYPESCRIPT__MODULE_FEDERATION_CONFIG_CHUNK,
  WATCH_OPTIONS__MODULE_FEDERATION__WEBPACK_CONFIG_CHUNK,
} from './module-federation.chunk.mjs';
import type {
  ModuleFederationConfig,
  SSRRemote,
} from './module-federation.types.mjs';
import { PreloadStartupScriptsPlugin } from './preload-startup-scripts.plugin.mjs';
import { RemoteScriptsPlugin } from './remote-scripts.plugin.mjs';
import { RemoteStylesheetsPlugin } from './remote-stylesheets.plugin.mjs';
import { SSRDevUpstreamsPlugin } from './ssr-dev-upstreams.plugin.mjs';
import { Utf8ChunkLoadingPlugin } from './utf8-chunk-loading.plugin.mjs';

// NOTE: an SSR host's server entry has to reach its SSR config through a
// dynamic import — a static import of the shared deps (e.g. react-dom/server)
// fails Module Federation's share-scope negotiation ({loadShareSync failed}).
// That async boundary is app code, so it lives next to the SSR config by
// convention, the same way {ssr-server.config.mts} does.
const SSR_SERVER_ENTRY_PATH = path.join(
  runtimePathById.config,
  'ssr-server.entry.mts',
);

// { landing: { webappEntry: 'https://…/remoteEntry.js' } }
//   → { landing: 'landing@https://…/remoteEntry.js' }
const generatePluginRemotes = (
  remotes: ModuleFederationConfig['remotes'] = {},
  entryKey: 'webappEntry' | 'ssrServerEntry',
) =>
  Object.fromEntries(
    Object.entries(remotes)
      .filter(
        ([, { browserOnly }]) =>
          !(browserOnly && entryKey === 'ssrServerEntry'),
      )
      .map(([remoteName, remote]) => {
        const remoteEntry = remote[entryKey];

        if (!remoteEntry) {
          throw new Error(
            `[bundler-webpack] Module Federation remote "${remoteName}" has no {${entryKey}}.${
              entryKey === 'ssrServerEntry'
                ? ' If only the browser loads it, set {browserOnly: true}.'
                : ''
            }`,
          );
        }

        return [remoteName, `${remoteName}@${remoteEntry}`];
      }),
  );

// NOTE: eager on the server only — nothing there is lazy-loaded for payload
// size, and the SSR server consumes the shared deps synchronously as soon as it
// starts. Required together with {webpackMode: "eager"} on the dynamic import
// in {ssr-server.entry.mts}: that one alone inlines the module, so the shared
// dep is consumed before negotiation (RUNTIME-006); this one alone leaves a
// separate chunk the server would then have to load. The browser keeps the
// non-eager deps — there the async negotiation is both correct and wanted.
const generateEagerShared = (shared: ModuleFederationConfig['shared'] = {}) =>
  Object.fromEntries(
    Object.entries(shared).map(([sharedName, sharedConfig]) => [
      sharedName,
      { ...sharedConfig, eager: true },
    ]),
  );

// Merge into the config passed to {generateEnvBasedWebpackConfig} — it is
// needed by every compilation of an app that uses Module Federation.
const generateModuleFederationCommonWebpackConfigFragment = ({
  name,
}: Pick<ModuleFederationConfig, 'name'>): Configuration =>
  merge(WATCH_OPTIONS__MODULE_FEDERATION__WEBPACK_CONFIG_CHUNK, {
    output: {
      // NOTE: must differ between every app on the page — webpack names its
      // global chunk array after it ({self.webpackChunk<uniqueName>}) and
      // defaults it to package.json {name}. Two apps on the same array: the
      // runtime loaded last takes it over, the other app's chunks register in
      // the wrong runtime, and hydration fails ("Cannot read properties of
      // undefined (reading 'call')").
      uniqueName: name,
      // !IMPORTANT: a remote that can't be loaded is a module that throws.
      // Without this, webpack keeps it, with no exports: from the second
      // `import()` on, it "succeeds" and gives nothing. An SSR host started
      // while a remote is down then answers 500 until it is restarted.
      // Not {strictModuleErrorHandling}: that one keeps the error for good.
      strictModuleExceptionHandling: true,
    },
  });

// A remote's files load on its hosts' pages, so the default publicPath '/'
// (common-webapp.fragment.mts) points at the HOST's origin — every chunk
// would 404 there, or come back as the host's HTML. Warns rather than
// overriding it: where the remote's files are is something only the app knows.
// A plugin (not a bare check) so it reads the final, merged config.
const REMOTE_PUBLIC_PATH_CHECK_PLUGIN_NAME = 'RemotePublicPathCheckPlugin';
const REMOTE_PUBLIC_PATH_CHECK_PLUGIN = {
  apply: (compiler: Compiler) =>
    compiler.hooks.thisCompilation.tap(
      REMOTE_PUBLIC_PATH_CHECK_PLUGIN_NAME,
      (compilation) => {
        if (compiler.options.output.publicPath === '/') {
          compilation.warnings.push(
            new compiler.webpack.WebpackError(
              `${REMOTE_PUBLIC_PATH_CHECK_PLUGIN_NAME}: output.publicPath is "/" — this remote's files load on its hosts' pages, where "/" is the host's origin. Set output.publicPath to where the remote's files are served (e.g. its CDN URL).`,
            ),
          );
        }
      },
    ),
};

// Merge into the webapp (browser) compilation — in CSR the only one there is.
// NOTE: a remote built for SSR also publishes {ssr-stylesheets.json} and
// {ssr-scripts.json} for its hosts' SSR (see RemoteStylesheetsPlugin,
// RemoteScriptsPlugin, and buildRemoteHeadTags in ./ssr-head). Not in CSR —
// there is no server HTML to put them in.
// NOTE: every app's page preloads its own startup scripts (see
// PreloadStartupScriptsPlugin) — the ones its dynamic imports marked
// `webpackPreload: true` lead to: after the first paint in SSR, at once in
// CSR (nothing paints before they've run).
const generateModuleFederationWebappWebpackConfigFragment = ({
  name,
  exposes,
  remotes,
  shared,
  pluginOptions = {},
}: ModuleFederationConfig): Configuration => {
  const isSsrRemote =
    Boolean(exposes) && process.env.MS_CLI__WEBPACK_SERVE_MODE === 'ssr';

  return {
    plugins: [
      new ModuleFederationPlugin(
        merge(
          {
            name,
            ...(exposes && {
              filename: REMOTE_ENTRY_FILENAME__WEBAPP,
              exposes,
            }),
            ...(remotes && {
              remotes: generatePluginRemotes(remotes, 'webappEntry'),
            }),
            ...(shared && { shared }),
          },
          ASYNC_STARTUP__MODULE_FEDERATION_CONFIG_CHUNK,
          TYPESCRIPT__MODULE_FEDERATION_CONFIG_CHUNK,
          pluginOptions,
        ),
      ),
      ...(exposes ? [REMOTE_PUBLIC_PATH_CHECK_PLUGIN] : []),
      ...(isSsrRemote
        ? [new RemoteStylesheetsPlugin(), new RemoteScriptsPlugin()]
        : []),
      new PreloadStartupScriptsPlugin({
        afterPaint: process.env.MS_CLI__WEBPACK_SERVE_MODE !== 'csr',
      }),
    ],
  };
};

// What the SSR host's server code knows of its remotes — the URLs of the
// files each remote's build publishes for it — so `buildRemoteHeadTags`
// (./ssr-head) works with nothing passed. Baked in at build time, because the
// remotes' URLs are build inputs: a production container may not have them in
// its environment. A plugin (not a bare DefinePlugin) so the compilation's own
// webpack is used.
// NOTE: the files sit next to the remote's server build (`ssrServerEntry`),
// so a remote's deploy switches them together with the server code.
const generateSSRRemotesDefinePlugin = (
  remotes: ModuleFederationConfig['remotes'] = {},
) => {
  const ssrRemotes: SSRRemote[] = Object.entries(remotes).flatMap(
    ([remoteName, { webappEntry, ssrServerEntry, browserOnly }]) =>
      ssrServerEntry && !browserOnly
        ? [
            {
              name: remoteName,
              remoteEntryUrl: webappEntry,
              stylesheetsUrl: new URL(SSR_STYLESHEETS_FILENAME, ssrServerEntry)
                .href,
              scriptsUrl: new URL(SSR_SCRIPTS_FILENAME, ssrServerEntry).href,
            },
          ]
        : [],
  );

  return {
    apply: (compiler: Compiler) =>
      new compiler.webpack.DefinePlugin({
        // NOTE: read in ./ssr-head/remote-head-tags.mts — keep in sync.
        MS_MODULE_FEDERATION__SSR_REMOTES: JSON.stringify(ssrRemotes),
      }).apply(compiler),
  };
};

// Merge into an SSR HOST's server compilation (the one that renders pages and
// loads its remotes' server code). A remote that hosts nothing leaves its own
// server compilation as it is.
const generateModuleFederationSSRServerWebpackConfigFragment = ({
  name,
  remotes,
  shared,
  pluginOptions = {},
}: ModuleFederationConfig): Configuration => {
  const remoteList = Object.values(remotes ?? {});

  // NOTE: nothing for the server to load: it stays as it is
  if (
    remoteList.length > 0 &&
    remoteList.every(({ browserOnly }) => browserOnly)
  ) {
    return { plugins: [new BrowserOnlyRemotesPlugin(remotes)] };
  }

  if (!fs.existsSync(SSR_SERVER_ENTRY_PATH)) {
    throw new Error(
      `[bundler-webpack] an SSR host needs ${SSR_SERVER_ENTRY_PATH}, which imports ./ssr-server.config.mjs dynamically ({webpackMode: "eager"}): the file is in "Server rendering" of @mainset/bundler-webpack/docs/module-federation.md.`,
    );
  }

  const pluginRemotes = generatePluginRemotes(remotes, 'ssrServerEntry');
  const eagerShared = generateEagerShared(shared);

  return {
    // NOTE: 'async-node' (not plain 'node') is required by
    // {@module-federation/node}'s runtime plugin.
    target: 'async-node',
    entry: { 'ssr-server.config': SSR_SERVER_ENTRY_PATH },
    plugins: [
      new NodeFederationPlugin(
        merge(
          {
            name,
            remotes: pluginRemotes,
            shared: eagerShared,
            runtimePlugins: [NODE_FEDERATION_RUNTIME_PLUGIN_PATH],
          },
          TYPESCRIPT__MODULE_FEDERATION_CONFIG_CHUNK,
          pluginOptions,
        ),
        {},
      ),
      // NOTE: patches how async chunks the remotes split off are loaded in
      // Node — fetched over HTTP instead of read from this app's disk.
      new StreamingTargetPlugin({
        name,
        remotes: pluginRemotes,
        shared: eagerShared,
      }),
      // TODO: drop once @module-federation/node decodes chunks as UTF-8 — see
      // utf8-chunk-loading.plugin.mts (a build warning says when).
      new Utf8ChunkLoadingPlugin(),
      new BrowserOnlyRemotesPlugin(remotes),
      generateSSRRemotesDefinePlugin(remotes),
      // NOTE: so @mainset/cli's SSR dev server reloads this host's server
      // once a remote is rebuilt (in a build, it writes nothing)
      new SSRDevUpstreamsPlugin(
        Object.entries(remotes ?? {}).flatMap(([remoteName, remote]) =>
          remote.ssrServerEntry && !remote.browserOnly
            ? [{ name: remoteName, url: remote.ssrServerEntry }]
            : [],
        ),
      ),
    ],
  };
};

// A REMOTE's extra compilation for SSR hosts: its exposed modules built as a
// CommonJS container ({ssr-remoteEntry.js}) a Node process can fetch and run.
// Returns a whole config (not a fragment): it reuses the SSR server base (its
// TS/SCSS loaders, CSS nulled out) WITHOUT its entry — the container must not
// build the app's own SSR server — and webpack-merge can't remove a key.
// Pass the same fragment as to {generateEnvBasedWebpackConfig}. Its
// {output.publicPath} is where browsers load the files from: when servers load
// theirs from elsewhere, set {ssrPublicPath}.
const generateModuleFederationSSRContainerWebpackConfig = (
  extendedWebpackConfig: Configuration,
  {
    name,
    exposes,
    remotes,
    shared,
    ssrPublicPath,
    pluginOptions = {},
  }: ModuleFederationConfig,
): Configuration => {
  if (!exposes) {
    throw new Error(
      `[bundler-webpack] "${name}" exposes nothing — an SSR container is only built for a remote.`,
    );
  }

  // NOTE: without the base's own entry — {merge} would combine it with the
  // container's `entry: {}` below instead of replacing it
  const ssrServerConfigWithoutEntry = generateSsrServerEnvBasedConfig();
  delete ssrServerConfigWithoutEntry.entry;
  const pluginRemotes = generatePluginRemotes(remotes, 'ssrServerEntry');
  // NOTE: '/' is the webapp preset's default, for a config that sets none
  const webappPublicPath = extendedWebpackConfig.output?.publicPath ?? '/';

  return merge<Configuration>(
    ssrServerConfigWithoutEntry,
    extendedWebpackConfig,
    {
      entry: {},
      // NOTE: not the base's 'node' — a hardcoded 'node' target bakes in
      // filesystem {require()} chunk loading before StreamingTargetPlugin can
      // switch it to HTTP, which breaks loading an exposed module's async chunk
      // from another process. Matches how {@module-federation/node}'s own
      // server-side remote examples set up their compiler.
      target: false,
      output: {
        // NOTE: next to the browser build, not in dist/private — the host's
        // Node process fetches it over HTTP, so it has to be served.
        path: path.join(runtimePathById.dist, 'public'),
        library: { type: 'commonjs-module' },
        // NOTE: content-hashed: a host that loaded one build's
        // {ssr-remoteEntry.js} fetches its chunks lazily, maybe after the next
        // build (or deploy) replaced them — under their own names, it still
        // gets the ones that entry was built with, never a newer chunk under
        // the old name.
        chunkFilename: '[name].[contenthash].mjs',
        // NOTE: a CommonJS container, whatever the config it is merged onto
        // sets (webpack 5.114 dropped {experiments.outputModule} for this)
        module: false,
        ...(ssrPublicPath && { publicPath: ssrPublicPath }),
      },
      // NOTE: the server's chunks come from {ssrPublicPath}, but the images are
      // for browsers: their URLs are in the markup, and the webapp's build
      // writes the files
      ...(ssrPublicPath &&
        typeof webappPublicPath === 'string' &&
        webappPublicPath !== 'auto' && {
          module: {
            generator: {
              'asset/resource': { publicPath: webappPublicPath, emit: false },
            },
          },
        }),
      // NOTE: the pinned webpack 5.110 still reads it (see ssr-server.generator)
      experiments: { outputModule: false },
      plugins: [
        // NOTE: NodeFederationPlugin (not plain ModuleFederationPlugin) even
        // for a remote that consumes nothing: the plain one leaves the exposed
        // module's async chunk on filesystem loading, which fails for a
        // consumer in another process.
        new NodeFederationPlugin(
          merge(
            {
              name,
              filename: REMOTE_ENTRY_FILENAME__SSR,
              // NOTE: Node hosts fetch a remote entry and {require()}-wrap it,
              // reading {module.exports} — the browser container's bare
              // {var <name> = …} global evaporates once wrapped that way.
              library: { type: 'commonjs-module' },
              remotes: pluginRemotes,
              exposes,
              ...(shared && { shared }),
              // NOTE: the browser build writes {mf-manifest.json} and
              // {mf-stats.json} into the same folder; two compilers writing
              // one file at once left it corrupt (two JSON documents in a
              // row). Hosts load this container by its URL, never through a
              // manifest, so it publishes none.
              manifest: false,
            },
            TYPESCRIPT__MODULE_FEDERATION_CONFIG_CHUNK,
            pluginOptions,
          ),
          {},
        ),
        new StreamingTargetPlugin({
          name,
          library: { type: 'commonjs-module' },
          remotes: pluginRemotes,
        }),
        new BrowserOnlyRemotesPlugin(remotes),
        // TODO: drop once @module-federation/node decodes chunks as UTF-8 —
        // see utf8-chunk-loading.plugin.mts (a build warning says when).
        new Utf8ChunkLoadingPlugin(),
      ],
    },
  );
};

export {
  generateModuleFederationCommonWebpackConfigFragment,
  generateModuleFederationSSRContainerWebpackConfig,
  generateModuleFederationSSRServerWebpackConfigFragment,
  generateModuleFederationWebappWebpackConfigFragment,
};
