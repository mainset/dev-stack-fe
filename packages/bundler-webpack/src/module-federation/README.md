# Module Federation in `@mainset/bundler-webpack`

Everything here exists to make one setup work: micro-frontends with
[Module Federation](https://module-federation.io) (`@module-federation/enhanced` and
`@module-federation/node`), **server-side rendered**, with a first paint as fast as a monolith's.
Plain Module Federation gets the browser side working. The rest is ours, written for problems we
hit in production:

- server rendering of remotes;
- remote CSS that arrives too late;
- script waterfalls;
- broken UTF-8;
- dev rebuild loops.

This document says what each piece is, which problem it solves, and how to use it. The
[last section](#porting-to-another-bundler) lists the behaviours that another bundler (e.g. Vite)
would have to reproduce.

The code comments next to each piece are the most detailed reference; this is the map.

## Contents

- [The setup](#the-setup)
- [Usage](#usage)
- [The config generators](#the-config-generators)
- [Build plugins](#build-plugins)
- [Server runtime helpers (`ssr-head`)](#server-runtime-helpers-ssr-head)
- [Files a remote publishes](#files-a-remote-publishes)
- [What the app itself must provide](#what-the-app-itself-must-provide)
- [Porting to another bundler](#porting-to-another-bundler)

## The setup

A **host** (shell) renders pages and loads modules that **remotes** expose. Both sides need them:
the host's browser bundle and the host's SSR server. So a remote is built twice, and a host's
server loads the remote's server build over HTTP.

```text
REMOTE (e.g. landing)                      HOST (e.g. shell)
─────────────────────                      ─────────────────
webapp compilation  ──► remoteEntry.js ──────► browser: loads the remote's modules
  + ssr-stylesheets.json ─┐
  + ssr-scripts.json ─────┼─────────────────► SSR server: puts the remote's CSS and
                          │                    script preloads in each page's <head>
SSR container compilation ┘
  ──► ssr-remoteEntry.js ────────────────────► SSR server: renders the remote's modules
      (CommonJS, fetched over HTTP)
own SSR server compilation (standalone dev page; unrelated to the host)
```

There are two entry points, kept apart on purpose:

| Import                                                | Runs                     | Holds                                                      |
| ----------------------------------------------------- | ------------------------ | ---------------------------------------------------------- |
| `@mainset/bundler-webpack/module-federation`          | at build time (webpack)  | config generators, constants, types                        |
| `@mainset/bundler-webpack/module-federation/ssr-head` | in the host's SSR server | `buildRemoteHeadTags`, `inlineCriticalCss`, … (no webpack) |

`ssr-head` imports nothing from webpack or Module Federation's build plugins, so the host's server
bundle doesn't carry them.

## Usage

One config object per app describes its Module Federation side
([`module-federation.types.mts`](./module-federation.types.mts)):

```js
const MODULE_FEDERATION_CONFIG = {
  name: 'landing', // unique per app: becomes output.uniqueName as well
  exposes: { './routes': path.join(runtimePathById.src, 'routes.tsx') }, // remotes only
  remotes: {
    // hosts only, keyed by the remote's `name`
    landing: {
      webappEntry: 'https://cdn.example/landing/remoteEntry.js', // the browser loads this
      ssrServerEntry: 'http://landing:3001/ssr-remoteEntry.js', // the host's server loads this
    },
  },
  shared: { react: { singleton: true }, 'react-dom': { singleton: true } }, // object form only
  pluginOptions: DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK, // optional, merged into every plugin
};
```

Then each compilation gets its fragment. In SSR mode `generateEnvBasedWebpackConfig()` returns
`[ssrServerConfig, ssrWebappConfig]`.

```js
// Every app: the common fragment goes into the fragment passed to generateEnvBasedWebpackConfig
const fragment = mergeWebpackConfig(
  generateModuleFederationCommonWebpackConfigFragment(MODULE_FEDERATION_CONFIG),
  { output: { publicPath: process.env.MF_PUBLIC_PATH } }, // a remote: where its files are served
);
const [ssrServer, ssrWebapp] = generateEnvBasedWebpackConfig(fragment);
const webapp = generateModuleFederationWebappWebpackConfigFragment(MODULE_FEDERATION_CONFIG);

// A HOST
export default [
  mergeWebpackConfig(ssrServer, generateModuleFederationSSRServerWebpackConfigFragment(MODULE_FEDERATION_CONFIG)),
  mergeWebpackConfig(ssrWebapp, webapp),
];

// A REMOTE: its own SSR server stays as generated; a third compilation is the container
export default [
  ssrServer,
  mergeWebpackConfig(ssrWebapp, webapp),
  generateModuleFederationSSRContainerWebpackConfig(
    mergeWebpackConfig(fragment, { output: { publicPath: process.env.MF_SSR_PUBLIC_PATH } }),
    MODULE_FEDERATION_CONFIG,
  ),
];
```

In CSR mode `generateEnvBasedWebpackConfig()` returns one config: merge the webapp fragment into it.
The real-world reference is the website repo: `apps/site/shell/config` (host) and
`apps/site/landing/config` (remote).

In the host's SSR config, per page:

```ts
import {
  buildRemoteHeadTags,
  inlineCriticalCss,
} from '@mainset/bundler-webpack/module-federation/ssr-head';

const headTags = await buildRemoteHeadTags();
const page = template
  .replace('</head>', () => `${headTags.join('')}</head>`)
  .replace(
    '<div id="root"></div>',
    () => `<div id="root">${renderToString(app)}</div>`,
  );

return { html: inlineCriticalCss(page) }; // optional, last: it reads the finished markup
```

## The config generators

All in [`module-federation.fragment.mts`](./module-federation.fragment.mts). Each one is a set of
fixes; every fix is listed with the problem it solves.

### `generateModuleFederationCommonWebpackConfigFragment({ name })`

Every compilation of a Module Federation app.

| Sets                                                  | Because                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `output.uniqueName = name`                            | webpack names its global chunk array after it (`self.webpackChunk<uniqueName>`), by default from `package.json`. Two apps with the same one share the array: the runtime loaded last takes it over, the other app's chunks register in the wrong runtime, and hydration fails with `Cannot read properties of undefined (reading 'call')`.     |
| `watchOptions.ignored`: `node_modules`, `dist`, `.mf` | Module Federation's tooling rewrites files there on every compile: DTS scratch tsconfigs, `mf-manifest.json`, and the error-code dumps in `.mf/`. With a polling watcher (Docker), each rewrite looks like a source change: an endless rebuild loop, and a TypeScript error in an exposed module shows up as that loop instead of as an error. |

### `generateModuleFederationWebappWebpackConfigFragment(config)`

The browser compilation, for hosts and remotes. It adds:

- **`ModuleFederationPlugin`**, with `experiments.asyncStartup: true`. Without it, the entry consumes
  the shared singletons synchronously, before share-scope negotiation gets an async tick, and
  throws `RUNTIME-006` (_Invalid loadShareSync function call_) on every load.
- **A remote's file is `remoteEntry.js`** (`REMOTE_ENTRY_FILENAME__WEBAPP`).
- **`RemotePublicPathCheckPlugin`** (remotes): warns when `output.publicPath` is `'/'`, our default.
  A remote's chunks load on its hosts' pages, where `/` is the host's origin: every chunk would
  404, or come back as the host's HTML.
- **[`RemoteStylesheetsPlugin`](#remotestylesheetsplugin) and
  [`RemoteScriptsPlugin`](#remotescriptsplugin)**: remotes built in SSR mode only. In CSR there's
  no server HTML to use them in.
- **[`PreloadStartupScriptsPlugin`](#preloadstartupscriptsplugin)**: every app.

### `generateModuleFederationSSRServerWebpackConfigFragment(config)`

A **host's** server compilation, the one that renders pages with its remotes' server code.

| Sets                                                                    | Because                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entry: config/ssr-server.entry.mts`, which must exist (else it throws) | the SSR config imports shared deps (`react-dom/server`) at its top level; reached through a static import, that fails share-scope negotiation (`loadShareSync failed`). The entry is the async boundary: [see below](#what-the-app-itself-must-provide).                                                                                       |
| `shared`: every entry `eager: true`                                     | the server consumes shared deps as soon as it starts, and nothing there is lazy for payload size. It works together with `webpackMode: "eager"` on the entry's dynamic import. Either one alone fails: eager import alone gives `RUNTIME-006`; eager shared alone leaves a chunk the server must load. The browser keeps non-eager deps.       |
| `target: 'async-node'`                                                  | required by `@module-federation/node`'s runtime plugin.                                                                                                                                                                                                                                                                                        |
| `NodeFederationPlugin` + its runtime plugin                             | loads remotes in Node. Its runtime plugin's path is passed explicitly: the package's own `useRuntimePlugin: true` resolves a file missing from its ESM build.                                                                                                                                                                                  |
| `StreamingTargetPlugin`                                                 | loads the remotes' async chunks over HTTP, instead of from this app's disk.                                                                                                                                                                                                                                                                    |
| [`Utf8ChunkLoadingPlugin`](#utf8chunkloadingplugin)                     | an upstream bug corrupts UTF-8 in remote chunks.                                                                                                                                                                                                                                                                                               |
| `DefinePlugin`: `MS_MODULE_FEDERATION__SSR_REMOTES`                     | each remote's name, `remoteEntry.js` URL, and the URLs of its `ssr-stylesheets.json` / `ssr-scripts.json` (next to `ssrServerEntry`). [`buildRemoteHeadTags`](#buildremoteheadtags) reads it, so a host passes nothing. Baked in at build time: remote URLs are build inputs, and a production container may not have them in its environment. |
| [`SSRDevUpstreamsPlugin`](#ssrdevupstreamsplugin)                       | under `@mainset/cli`'s SSR dev server only: names the remotes' dev servers, so the host's server starts again with a remote's new code once it is rebuilt.                                                                                                                                                                                     |

Pass it only the remotes that have an `ssrServerEntry`; it throws for one without.

`@module-federation/node` is loaded through its **CommonJS** build
([`module-federation-node.mts`](./module-federation-node.mts)). `StreamingTargetPlugin` copies
some of its own functions' source text into the generated runtime. In the ESM build those
functions call `__require` (a bundler helper), which then leaks into the app bundle:
`__require is not defined`.

### `generateModuleFederationSSRContainerWebpackConfig(fragment, config)`

A **remote's** extra compilation for SSR hosts: its exposed modules as a container that a Node
process can fetch and run (`ssr-remoteEntry.js`). It returns a whole config, not a fragment: it
reuses the SSR server base (its loaders, with CSS nulled out) _without_ its entry, and
webpack-merge can't remove a key.

| Sets                                                        | Because                                                                                                                                                                                                          |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `target: false` (not the base's `'node'`)                   | `'node'` bakes in filesystem `require()` chunk loading before `StreamingTargetPlugin` can switch it to HTTP. Loading an exposed module's async chunk from another process then fails.                            |
| `library: { type: 'commonjs-module' }` (output and plugin)  | a Node host fetches the remote entry, wraps it in `require()`, and reads `module.exports`. The browser container's `var <name> = …` global is lost in that wrapper.                                              |
| `output.path: dist/public`                                  | the host fetches it over HTTP, so it must be served (not in `dist/private`).                                                                                                                                     |
| `NodeFederationPlugin`, even if the remote consumes nothing | plain `ModuleFederationPlugin` leaves the exposed module's async chunks on filesystem loading.                                                                                                                   |
| `output.chunkFilename: [name].[contenthash].mjs`            | a host loads the chunks lazily, maybe after the next build or deploy replaced them: by their own names, it still gets the ones its `ssr-remoteEntry.js` was built with, never a newer chunk under the same name. |
| `manifest: false`                                           | the webapp writes `mf-manifest.json` / `mf-stats.json` into the same folder; two compilers writing them at once corrupted them. Hosts load the container by its URL.                                             |
| `StreamingTargetPlugin`, `Utf8ChunkLoadingPlugin`           | as for the host.                                                                                                                                                                                                 |

Give it the **server-facing** `output.publicPath`: the address the host's server reaches the remote
at (in Docker, a service name; never `localhost`). Asset URLs (images) still have to be the
browser-facing ones, because they end up in the HTML: set
`module.generator['asset/resource'].publicPath` to the browser's.

### `DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK`

An opt-in preset for `pluginOptions` ([`module-federation.chunk.mts`](./module-federation.chunk.mts)),
for dev builds in Docker on macOS/Windows. There, bind mounts don't propagate file-system events,
so webpack polls, and it can't tell its own generated output from an edit:

- **DTS types folder**: moved into `node_modules/.mf-types`, which Docker setups usually mask with
  a volume.
- **Hot types reload**: off. Its output path (`<app>/.dev-server`) is hardcoded. Live reload of the
  remote's code still works.

## Build plugins

None of these is exported on its own: the generators apply them. They read webpack's chunk graph
or Module Federation's manifest, so their output always names the build's real files.

### `RemoteStylesheetsPlugin`

[`remote-stylesheets.plugin.mts`](./remote-stylesheets.plugin.mts). Remote, webapp compilation, SSR
mode.

**Problem.** An exposed module's CSS lives in the remote's async chunk. Module Federation's browser
runtime requests it only after JS runs. The host's SSR HTML already has the markup, but nothing in
it points to the CSS, so the page paints unstyled (FOUC) until the chunk loads.

**Solution.** It emits `ssr-stylesheets.json`: for each exposed module, its stylesheets, with
`href` and `content`. The host's server puts them in `<head>` with
[`buildRemoteHeadTags`](#buildremoteheadtags).

- **Data source.** Module Federation's own manifest (`assets.css.sync` per expose), read from the
  compilation, never from disk (only the webapp writes `mf-manifest.json`; the SSR container
  publishes none).
- **`href`** is exactly `publicPath + file`: what webpack's CSS loader compares against. A
  `<link href>` or `<style data-href>` with that URL counts as already on the page, so it isn't
  fetched again after hydration. That's why `output.publicPath` must be absolute, not `'auto'`.
- **`content`** lets the host inline the CSS instead of linking it. A link holds the first paint
  until the file arrives from the remote's origin, which means a new connection first. The URLs
  inside must be absolute too: inlined, they resolve against the page.
- **Scope.** Only `sync` CSS, what the module needs to render; lazy chunks' CSS loads with them.

### `RemoteScriptsPlugin`

[`remote-scripts.plugin.mts`](./remote-scripts.plugin.mts). Remote, webapp compilation, SSR mode.

**Problem.** The browser finds a remote's scripts one after another: `remoteEntry.js` once the
host's startup code runs, then each exposed module's chunks once the host imports it. Each step is
a round trip; on a phone, that's seconds between the page painting and the page working.

**Solution.** It emits `ssr-scripts.json`: for each exposed module, the full URLs of its `sync`
scripts, from the same manifest and for the same reasons as above. The host preloads them with the
page. If `publicPath` is `'auto'`, it warns and emits nothing: the hosts just don't preload.

### `PreloadStartupScriptsPlugin`

[`preload-startup-scripts.plugin.mts`](./preload-startup-scripts.plugin.mts). Every app, webapp
compilation (wherever html-webpack-plugin builds a page).

**Problem.** The same waterfall within the app itself: entry → `bootstrap` (Module Federation's
async boundary) → the app → shared libraries (react, …). The browser learns of each one only by
running the one before.

**Solution.** It preloads them all from the top of `<head>`:

- **SSR:** an inline script that preloads them after the first paint
  ([`buildPreloadAfterPaintCode`](#buildpreloadafterpaintcodeurls)).
- **CSR** (`--serveMode csr`): `<link rel="preload" as="script">` tags, requested with the entry.
  The page paints nothing until these scripts have run, so waiting for a paint would only delay
  them. There's also no inline script, so a page whose Content-Security-Policy allows scripts only
  from its CDN needs nothing more. An inline script would be blocked there, and the preloads with it.

The list comes from the chunk graph:

- From each entry, it follows the dynamic imports marked **`webpackPreload: true`**, and theirs in
  turn. Mark the startup chain: `import(/* webpackPreload: true */ './bootstrap')`. Only marked
  imports are followed, so lazy features (analytics, chat) stay off the startup path.
- For the shared libraries those chunks consume, it takes the chunk the app _provides_ them in
  (what the federation runtime loads when the app is the host), not the consumer's fallback chunk.
- The entries' own files are skipped: they're on the page already.

It reads `ProvideSharedModule._name`, an internal of `@module-federation/enhanced` 2.x. If a release
renames it, shared libraries just aren't preloaded and a build warning says so.

### `SSRDevUpstreamsPlugin`

[`ssr-dev-upstreams.plugin.mts`](./ssr-dev-upstreams.plugin.mts). An SSR host's server
compilation. A host's server loads its remotes' code at runtime, from their own dev servers, so
nothing in the host's build changes when a remote is rebuilt. Under `@mainset/cli`'s SSR dev
server (`ms-cli web-app --exec serve`), this plugin writes `ssr-server.dev-upstreams.json` next to
the compiled SSR config: each remote's name and `ssrServerEntry`. The dev server then follows those
dev servers' builds:

- it starts the host's server once every remote has built (no script needs to wait for them). A
  remote whose dev server isn't reachable is waited for 30 seconds only: the host then starts
  without it, and again once it has built;
- while a remote rebuilds, page requests wait;
- once it has rebuilt, the host's server starts again in a new process, which loads the remote's
  new code, and open pages reload.

A remote served by something else (a CDN, a static server) is loaded as it is, and never reloads
the host. Only a host's own remotes are followed, not the remotes of those remotes.

The file's name comes from the `MS_CLI__SSR_DEV__UPSTREAMS_FILENAME` environment variable, which
the dev server sets: in a build, or with an older CLI, the plugin writes nothing.

### `Utf8ChunkLoadingPlugin`

[`utf8-chunk-loading.plugin.mts`](./utf8-chunk-loading.plugin.mts). Host server and remote SSR
container.

**Problem.** A bug in `@module-federation/node` (2.7.53, `httpVmStrategy`): it loads a remote chunk
over HTTP with `data += chunk.toString()`, which decodes every network packet on its own. A UTF-8
character split across two packets becomes `��`. Which character gets split depends only on where
the packet boundaries fall, so any change to a remote can move it onto text: a Cyrillic letter in a
translation. The server's HTML then differs from the browser's render: a hydration error, and the
page is re-rendered in the browser.

**Solution.** It patches the generated runtime code (before hashing) to call
`res.setEncoding("utf8")` first; Node then keeps characters whole across packets.

**Removal.** When the loader changes (the patched line is gone, or it sets an encoding itself), a
build warning says to check upstream and remove the plugin.

## Server runtime helpers (`ssr-head`)

[`ssr-head/`](./ssr-head). Import these from the host's SSR config, at request time.

### `buildRemoteHeadTags()`

[`remote-head-tags.mts`](./ssr-head/remote-head-tags.mts). It returns the `<head>` tags for every
SSR remote, for each one:

- its stylesheets, inlined as `<style data-href="…">`;
- one preload-after-paint script for its `remoteEntry.js` and the exposed modules' scripts.

It reads `MS_MODULE_FEDERATION__SSR_REMOTES` (set by the server generator), so it takes no
arguments.

- **Caching.** Each file is fetched once per process, and the tags are built once. That assumes the
  host restarts when a remote deploys, the same as for the remote's server code. In development,
  `@mainset/cli`'s dev server starts the host's server again whenever a remote is rebuilt (see
  [`SSRDevUpstreamsPlugin`](#ssrdevupstreamsplugin)).
- **Never throws.** A page without these is slower or briefly unstyled, which is no reason for a 500. A 404 (a remote built with an older bundler-webpack) is logged once and remembered as empty.
  Other failures are logged and retried on the next request.
- **Every exposed module, on every page.** That's right when the host imports all its remotes'
  modules at startup (e.g. route trees). If it doesn't, some pages get unused CSS and preloads.

### `buildPreloadAfterPaintCode(urls)`

[`preload-after-paint.mts`](./ssr-head/preload-after-paint.mts). The inline script shared by
`PreloadStartupScriptsPlugin` (build time) and `buildRemoteHeadTags` (per request). It adds
`<link rel="preload" as="script">` for each URL, **after the first contentful paint**. Where paint
timing isn't reported (older Safari), it waits two animation frames instead.

- **Not with the HTML.** Preloads requested with the HTML compete with the first paint for the
  connection (fonts, the hero image). Lighthouse's mobile simulation also counts each one as holding
  the LCP: we measured simulated LCP go from 2.7 s to 3.3 s with 12 preloads, while the real LCP
  didn't move.
- **`preload`, not `<script>`.** The files are downloaded, not run; the runtime runs each chunk when
  it needs it and finds it already downloaded.
- **No `crossorigin`.** Chunks load with plain `<script>` tags, and a preload is only reused by a
  request with the same CORS mode.
- **CSP.** It's an inline script, so a policy with `script-src` must allow it (e.g. by hash).

### `inlineCriticalCss(html)` / `extractCriticalCss(stylesheets, html)`

[`critical-css.mts`](./ssr-head/critical-css.mts).

**Problem.** Inlining whole stylesheets removes the render-blocking requests, but every HTML
response then carries all the CSS. With a design system's full stylesheet (`@mainset/ui-core`,
~187 KB), mainset.io's `/en` went from 28 KB to 48 KB gzipped.

Build-time purging can't fix that:

- class names are composed at runtime from props;
- no single build sees every app of a federated graph;
- client-only UI (dialogs, toasts, menus) isn't in the server HTML.

**Solution.** Per-request critical CSS from a class index (same idea as Angular's / Beasties'
critical-CSS inlining, done with an index for speed). Call it last, on the finished page.

1. **Collect.** It takes every `<style data-href="URL">` on the page: the host's own (from
   [`InlineStylesheetsPlugin`](../plugins/README.md#inlinestylesheetsplugin)) and the remotes'
   (from `buildRemoteHeadTags`).
2. **Index.** Each stylesheet is parsed once per process (postcss + postcss-selector-parser) into
   rules and the classes each selector requires. Per page, the page's `class="…"` tokens are
   matched against it: about 2 ms for 1,500 rules.
3. **Keep.**
   - A selector stays when every class it requires is on the page. `:is()` / `:where()` need one of
     theirs; `:not()` needs none.
   - Rules without class names always stay: tokens, `[data-theme]`, element rules, `@font-face`.
   - Custom properties stay only if a kept rule or the markup reads them (transitively, across
     stylesheets).
   - `@keyframes` stay only if a kept rule animates with them.
   - Anything it can't parse is kept. It can only keep too much, never too little.
4. **Write.** All of the stylesheets become **one `<style>` with no `data-href`**. Each one is then
   linked whole by `<link rel="stylesheet" href="URL">` at the **end of `<body>`**.

Why it's built this way:

- **No `data-href` on the critical `<style>`.** Webpack's CSS loader takes a `<style data-href>` as
  the whole file and would never load it. It finds the `<link href>` instead.
- **Links at the end of `<body>`.** They don't hold the first paint (they block only content after
  them, and there is none), they're cached apart from the page, and they style what the browser
  renders later. There's no inline JS, so a CSP needs no change.
- **Scripts wait.** The page's scripts wait for those pending stylesheets, so the app starts fully
  styled.
- **Async CSS goes to `<body>`.** CSS that a chunk loads later is appended to `<body>`
  (mini-css-extract-plugin's `insert`, in `webpack-config/config-fragments/prod.fragment.mts`), so
  it still comes after these links in the cascade.

Result on mainset.io `/en`: 48 KB → 15.6 KB gzipped (28 KB before the design system's stylesheet
was added). The first paint was identical with JS off and every `.css` file blocked, in light and
dark.

`extractCriticalCss(stylesheets, html)` is the same matching without the HTML rewrite: CSS texts in,
critical CSS out.

Tests: `pnpm test` in the package (Node's test runner, on the build).

## Files a remote publishes

Its contract with whatever deploys and loads it (`module-federation.chunk.mts`):

| File                   | Built by                      | Read by                       | Deploy with             |
| ---------------------- | ----------------------------- | ----------------------------- | ----------------------- |
| `remoteEntry.js`       | webapp compilation            | hosts' browsers               | the browser files (CDN) |
| `ssr-remoteEntry.js`   | SSR container compilation     | hosts' SSR servers, over HTTP | the server build        |
| `ssr-stylesheets.json` | webapp compilation (SSR mode) | hosts' SSR servers            | **the server build**    |
| `ssr-scripts.json`     | webapp compilation (SSR mode) | hosts' SSR servers            | **the server build**    |

The two JSON files are written next to the browser build, but deploy them with
`ssr-remoteEntry.js`. They then switch together with the server code that renders the markup they
describe. Their names are exported as `SSR_STYLESHEETS_FILENAME` and `SSR_SCRIPTS_FILENAME`.

## What the app itself must provide

A few requirements are app code, so the toolchain can't add them:

- **A host's `config/ssr-server.entry.mts`**: the async boundary in front of the SSR config.
  The generator throws if it's missing.

  ```ts
  const { default: ssrServerConfig } = await import(
    /* webpackMode: "eager" */ './ssr-server.config.mts'
  );
  export default ssrServerConfig;
  ```

  `webpackMode: "eager"` matters for more than size. With a separate chunk,
  `StreamingTargetPlugin`'s file loader would load it with `require`, which the ESM server bundle
  doesn't have (`require is not defined`): the promise never settles, and the SSR server dies.

- **`self` in Node.** The reference host aliases `globalThis.self = globalThis` in that entry,
  before anything loads a remote. Browser-target remote code refers to `self`
  (`self["webpackChunk…"]`).
- **An absolute `output.publicPath` for remotes**, never `'auto'`: auto-detection relies on
  `document.currentScript`, which a Node host doesn't have. The browser build uses the CDN URL; the
  SSR container uses the server-facing URL.
- **`webpackPreload: true`** on the app's startup `import()`s, for `PreloadStartupScriptsPlugin`.
- **One version of each `singleton` in a graph**: a singleton runs one version, the highest one
  loaded.

## Porting to another bundler

When moving off webpack (e.g. to Vite with `@module-federation/vite`), these are the behaviours to
keep. The rows are written as requirements, not as webpack code. Some disappear with ESM output;
check each one against the new runtime.

| Behaviour                                                          | Why it exists                                                    | Notes for a port                                                                                                                                              |
| ------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A unique chunk registry per app                                    | apps on one page overwrite each other's runtime                  | only for runtimes with a global chunk array; native ESM chunks have none.                                                                                     |
| An async boundary before shared deps are used                      | share-scope negotiation must finish first (`RUNTIME-006`)        | browser and server alike; on the server, also no separate chunk for the boundary.                                                                             |
| Absolute public paths for remotes, browser and server ones         | a remote's files load on another origin, or from another process | Vite: `base`, and a separate server-facing one for the SSR build.                                                                                             |
| A remote's server build that a Node host loads over HTTP           | the host's SSR renders remote modules                            | what `@module-federation/node` does here; check the new runtime's Node support and its HTTP chunk loading.                                                    |
| UTF-8-safe decoding of remote chunks in Node                       | `��` in the HTML, then hydration errors                          | test it: put a multi-byte character across a chunk boundary.                                                                                                  |
| Per expose: its sync CSS (`href` + `content`) and sync JS URLs     | FOUC, and the script waterfall on host pages                     | from the Module Federation manifest if the plugin emits one, otherwise from Vite's `build.manifest` (each entry's `css` and `imports`).                       |
| CSS already on the page counts as loaded                           | no double fetch after hydration                                  | learn how the new CSS loader detects an existing stylesheet (webpack: `<link href>` / `<style data-href>`) and emit the inlined and linked tags in that form. |
| Startup scripts preloaded after the first paint, not with the HTML | the waterfall, without competing with the LCP                    | Vite adds `<link rel="modulepreload">` with the HTML by default: restrict it (`build.modulePreload`) and inject the after-paint script instead.               |
| Critical CSS per request, full files linked at the end of `<body>` | page weight with a large design-system stylesheet                | the `ssr-head` helper is bundler-independent; the critical `<style>` must not look like the full file to the new CSS loader.                                  |
| CSS loaded later appended after the page's stylesheets             | cascade order with body-end links                                | check where the new runtime inserts lazy CSS (Vite's preload helper appends to `<head>`).                                                                     |
| Generated files never trigger the watcher                          | rebuild loops when polling (Docker)                              | ignore the plugin's manifest, types and diagnostics folders.                                                                                                  |
| A host's SSR remotes named to the CLI's dev server                 | the host's SSR keeps a rebuilt remote's old code                 | when `MS_CLI__SSR_DEV__UPSTREAMS_FILENAME` is set, write `{ "upstreams": [{ "name", "url" }] }` under that name next to the compiled SSR config.              |
