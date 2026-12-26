# Module Federation

Build a page from the code of several apps, each built and deployed on its own, in the browser and on the server.

| Word       | Meaning                                                                   |
| ---------- | ------------------------------------------------------------------------- |
| **Remote** | An app that gives some of its modules to others: it _exposes_ them        |
| **Host**   | An app that loads those modules when it runs. It decides what the page is |
| Shared     | Libraries that all apps of a page use one copy of, such as React          |

An app can be both. It works with [`@module-federation/enhanced`](https://module-federation.io), which comes with this package. One call makes the whole config:

```js
// config/webpack.config.mjs of the remote "catalog"
import { generateModuleFederationWebpackConfig } from '@mainset/bundler-webpack/module-federation';

export default generateModuleFederationWebpackConfig(
  {
    name: 'catalog',
    exposes: { './ProductList': './src/product-list.tsx' },
    shared: {
      react: { singleton: true },
      'react-dom': { singleton: true },
    },
  },
  {
    // Where browsers load this app's files from: a full address
    output: { publicPath: process.env.PUBLIC_PATH || 'http://localhost:3001/' },
    // CSR dev server only: the hosts that may load them
    devServer: { allowedOrigins: ['http://localhost:3000'] },
  },
);
```

```js
// config/webpack.config.mjs of the host "store"
import { generateModuleFederationWebpackConfig } from '@mainset/bundler-webpack/module-federation';

const CATALOG_URL = process.env.CATALOG_URL || 'http://localhost:3001/';

export default generateModuleFederationWebpackConfig({
  name: 'store',
  remotes: {
    catalog: {
      webappEntry: `${CATALOG_URL}remoteEntry.js`,
      // SSR mode only
      ssrServerEntry: `${process.env.CATALOG_SSR_URL || CATALOG_URL}ssr-remoteEntry.js`,
    },
  },
  shared: {
    react: { singleton: true },
    'react-dom': { singleton: true },
  },
});
```

The rest is a normal app, with the files of [Configuration](./configuration.md#files-a-build-looks-for). What is different in the code is below, first for client rendering, then what server rendering adds.

## Client rendering

The remote. It is also an app of its own, so you can work on it without the host:

```tsx
// src/product-list.tsx
import { useState } from 'react';

import * as styles from './product-list.module.scss';

export const ProductList = () => {
  const [count, setCount] = useState(0);

  return (
    <section className={styles.list}>
      <button onClick={() => setCount(count + 1)}>In the cart: {count}</button>
    </section>
  );
};
```

```ts
// src/index.ts, the same in the remote and in the host
import(/* webpackPreload: true */ './bootstrap');
```

```tsx
// src/bootstrap.tsx of the remote
import { createRoot } from 'react-dom/client';

import { ProductList } from './product-list';

createRoot(document.getElementById('root')!).render(<ProductList />);
```

The host:

```tsx
// src/app.tsx
export const loadApp = async () => {
  // Always import(): the module comes from another app when this one runs
  const { ProductList } = await import('catalog/ProductList');

  return (
    <main>
      <h1>Store</h1>
      <ProductList />
    </main>
  );
};
```

```tsx
// src/bootstrap.tsx of the host
import { createRoot } from 'react-dom/client';

import { loadApp } from './app';

createRoot(document.getElementById('root')!).render(await loadApp());
```

Start both, each in its folder:

```bash
# the remote
PORT=3001 NODE_ENV=development ms-cli web-app --exec serve --serveMode csr --no-open
# the host
PORT=3000 NODE_ENV=development ms-cli web-app --exec serve --serveMode csr
```

### Rules for the code

| Rule                                                                                      | Because                                                                                                                                       |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/index.ts` only imports the rest, with `import()`                                     | The apps first agree on the versions of the shared libraries. Code that uses React must run after that                                        |
| A host imports a remote with `import()`, never `import … from`                            | A static import runs before the remote is loaded: `Cannot read properties of undefined (reading 'call')`                                      |
| `webpackPreload: true` on the imports the page needs to start                             | The browser learns of each script only by running the one before. Marked ones are requested early, together. Not for features that load later |
| Every app has its own `name`                                                              | Apps with one name overwrite each other's code on the page                                                                                    |
| Shared libraries are in the `dependencies` of each app, React and the like as `singleton` | The version comes from there. A singleton runs once, in the highest version any app brings                                                    |
| The remote's `output.publicPath` is a full address                                        | Its files load on the host's pages, where `/` is the host. `auto` works only in a browser, not in the host's server                           |

## Server rendering

In SSR mode the host's server loads the remote's code over HTTP and renders it. The configs above are ready for that: `generateModuleFederationWebpackConfig` builds the remote a second time, for servers.

**Both apps** use `hydrateRoot` in `src/bootstrap.tsx`:

```tsx
// src/bootstrap.tsx of the host
import { hydrateRoot } from 'react-dom/client';

import { loadApp } from './app';

hydrateRoot(document.getElementById('root')!, await loadApp());
```

**The remote** gets a `config/ssr-server.config.mts` like [any server-rendered app](../../cli/docs/ssr-server.md). It renders the remote's own page, and serves `dist/public`, where the host's server finds the files it needs.

**The host** gets two files. The first is always the same:

```ts
// config/ssr-server.entry.mts
const { default: ssrServerConfig } = await import(
  /* webpackMode: "eager" */ './ssr-server.config.mjs'
);

export default ssrServerConfig;
```

`.mjs` finds the `.mts` file. The `import()` lets the shared libraries be agreed on before the server uses them. `eager` keeps the config in the same file: a separate one would be loaded with `require`, which an ES module doesn't have.

```ts
// config/ssr-server.config.mts
import { buildRemoteHeadTags } from '@mainset/bundler-webpack/module-federation/ssr-head';
import { runtimePathById } from '@mainset/cli/runtime';
import {
  type SSRConfigParams,
  readHtmlTemplate,
  renderHtmlTemplate,
} from '@mainset/cli/ssr-server';
import path from 'path';
import { renderToString } from 'react-dom/server';

import { loadApp } from '../src/app';

const ssrServerConfig: SSRConfigParams = {
  serveStatics: [{ rootPath: path.join(runtimePathById.dist, 'public') }],
  renderSSRContentByPath: {
    '/{*any}': async () => ({
      html: renderHtmlTemplate(await readHtmlTemplate(), {
        rootId: 'root',
        html: renderToString(await loadApp()),
        // The remotes' styles, and an early request for their scripts
        headTags: await buildRemoteHeadTags(),
      }),
    }),
  },
};

export default ssrServerConfig;
```

Without `buildRemoteHeadTags` the remote's part shows unstyled until its scripts run. In development it does so with it too: styles are in the scripts there, and the list of files is empty. Look at a production build.

Start both with `--serveMode ssr`, or without the option. The host waits for the remote's first build. If it can't reach the remote's dev server, it starts without it after 30 seconds. A remote that stops while you work holds the next page as long. When the remote changes, the host's server starts again with the new code and the open pages reload.

To send only the CSS each page uses, add [critical CSS](./critical-css.md): `inlineCriticalCss` takes the remotes' styles too.

### The host's own styles

The host's code is behind `import('./bootstrap')`, so the CSS Modules it uses are not in the server's page: they load with the scripts. Put what the first paint needs into [global styles](./styles-and-assets.md#global-styles), or import those files in the entry as well:

```ts
// src/index.ts of the host
import './app.module.scss';

import(/* webpackPreload: true */ './bootstrap');
```

## When a remote is down

The `import()` of a remote that can't be loaded fails, and with it everything that waits for it: the server answers 500, the browser shows an empty page. Give it something to show instead:

```tsx
// src/app.tsx of the host
const loadCatalog = () =>
  import('catalog/ProductList').catch((error: unknown) => {
    console.error('The catalog is not available.', error);

    return { ProductList: () => <p>The catalog is not available.</p> };
  });

export const loadApp = async () => {
  const { ProductList } = await loadCatalog();

  return (
    <main>
      <h1>Store</h1>
      <ProductList />
    </main>
  );
};
```

- Every `import()` tries again. A host that calls it for each page, as here, shows the remote as soon as it is back, without a restart.
- A server that has loaded the remote before keeps its code, and renders it while the remote is down. The browser can't load it then: it shows the fallback, and React reports that the two differ (error 418).
- For TypeScript, the fallback of a component with props takes the same ones: `({ title }: { title: string }) => …`.

## A remote only the browser loads

A chat or a map that has no place in the server's HTML. The server then needs no address for it:

```js
// config/webpack.config.mjs of the host
import { generateModuleFederationWebpackConfig } from '@mainset/bundler-webpack/module-federation';

export default generateModuleFederationWebpackConfig({
  name: 'store',
  remotes: {
    chat: {
      webappEntry: 'https://cdn.example.com/chat/remoteEntry.js',
      browserOnly: true,
    },
  },
  shared: {
    react: { singleton: true },
    'react-dom': { singleton: true },
  },
});
```

```tsx
// src/chat.tsx
import { Suspense, lazy } from 'react';

const ChatWidget = lazy(async () => {
  const { ChatWidget } = await import('chat/ChatWidget').catch(
    (error: unknown) => {
      // The server never has the chat: it sends the "Loading…" below
      if (typeof window === 'undefined') {
        throw error;
      }

      // Suspense doesn't catch a failed import: without this, a chat that is
      // down takes the whole page with it
      return { ChatWidget: () => <p>The chat is not available.</p> };
    },
  );

  return { default: ChatWidget };
});

export const Chat = () => (
  <Suspense fallback={<p>Loading…</p>}>
    <ChatWidget />
  </Suspense>
);
```

On the server the `import()` fails on purpose, so the page has the fallback. In the browser React says that the server could not finish this part (error 419, in development `Switched to client rendering`) and renders the widget. That is expected. A host whose remotes are all `browserOnly` needs no `config/ssr-server.entry.mts`.

The chat itself is an app in [CSR mode](#client-rendering). Two settings of its dev server are for such a host:

```js
// config/webpack.config.mjs of the remote
import { generateModuleFederationWebpackConfig } from '@mainset/bundler-webpack/module-federation';

export default generateModuleFederationWebpackConfig(
  {
    name: 'chat',
    exposes: { './ChatWidget': './src/chat-widget.tsx' },
    shared: {
      react: { singleton: true },
      'react-dom': { singleton: true },
    },
  },
  {
    output: { publicPath: process.env.PUBLIC_PATH || 'http://localhost:3002/' },
    devServer: {
      allowedOrigins: ['http://localhost:3000'],
      // React's message above would cover the host's page
      client: { overlay: { runtimeErrors: false } },
    },
  },
);
```

## Options

`generateModuleFederationWebpackConfig(moduleFederationConfig, config?, { paths, extend }?)`

### ModuleFederationConfig

| Field           | Type                                           | Default             | Meaning                                                                                                                                          |
| --------------- | ---------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`          | `string`                                       | required            | The app's name, different in every app. Hosts import from it: `catalog/…`                                                                        |
| `exposes`       | `Record<string, string>`                       | none                | Makes the app a remote. Key: `./` and the name hosts import. Value: the file, from the project's root                                            |
| `remotes`       | `Record<string, ModuleFederationRemote>`       | none                | Makes the app a host. Key: the remote's `name`                                                                                                   |
| `shared`        | `Record<string, ModuleFederationSharedConfig>` | none                | The libraries to share, always as objects: `{ react: { singleton: true } }`. [Fields](https://module-federation.io/configure/shared)             |
| `ssrPublicPath` | `string`                                       | `output.publicPath` | A remote's: where hosts' servers load its server files from, when it is not where browsers do                                                    |
| `pluginOptions` | object                                         | `{}`                | Merged into the options of every Module Federation plugin, for [anything else](https://module-federation.io/configure/) it can do, such as `dts` |

### ModuleFederationRemote

| Field            | Type      | Default                            | Meaning                                                                                                                       |
| ---------------- | --------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `webappEntry`    | `string`  | required                           | The address of the remote's `remoteEntry.js`, for browsers                                                                    |
| `ssrServerEntry` | `string`  | required in SSR mode, see the next | The address of its `ssr-remoteEntry.js`, for the host's server                                                                |
| `browserOnly`    | `boolean` | `false`                            | The host's server never loads it. Without this, a missing `ssrServerEntry` stops the build: most likely a variable is not set |

The addresses are fixed when you build the host. There are two because browsers and servers often reach the same files at different addresses.

### The second and third argument

They are those of [`generateEnvBasedWebpackConfig`](./configuration.md#generateenvbasedwebpackconfig), with one more extension. Your extensions come last, after the Module Federation part. In an SSR host `paths.ssrServerConfig` has no effect: its server starts from `config/ssr-server.entry.mts`.

| Field                 | For the build of                                               |
| --------------------- | -------------------------------------------------------------- |
| `extend.webapp`       | the browser's files                                            |
| `extend.ssrServer`    | the app's own server. SSR mode                                 |
| `extend.ssrContainer` | the exposed modules for hosts' servers. SSR mode, remotes only |

| Mode | Returns                                                              |
| ---- | -------------------------------------------------------------------- |
| CSR  | One config                                                           |
| SSR  | `[server, browser]`, and for a remote `[server, browser, container]` |

## Deploy a remote

A build in SSR mode writes all of this to `dist/public`:

| File                                              | Loaded by                   | From                                         | Deploy with       |
| ------------------------------------------------- | --------------------------- | -------------------------------------------- | ----------------- |
| `remoteEntry.js`, `js/`, `css/`, `assets/`        | browsers                    | `output.publicPath`                          | the browser files |
| `ssr-remoteEntry.js`                              | hosts' servers              | their `ssrServerEntry`                       | the server files  |
| `*.mjs`, next to it                               | hosts' servers, when needed | `ssrPublicPath`, or else `output.publicPath` | the server files  |
| `ssr-stylesheets.json`, `ssr-scripts.json`        | hosts' servers              | the folder of `ssrServerEntry`               | the server files  |
| `mf-manifest.json`, `mf-stats.json`, `@mf-types…` | tools                       | not needed in production                     | nothing           |

A build in CSR mode has only the first and the last row, and writes them to `dist`.

The simplest way: put the whole folder at one address that browsers and servers can both reach. With a CDN for browsers and an address inside your network for servers:

```js
// config/webpack.config.mjs of the remote
import { generateModuleFederationWebpackConfig } from '@mainset/bundler-webpack/module-federation';

export default generateModuleFederationWebpackConfig(
  {
    name: 'catalog',
    exposes: { './ProductList': './src/product-list.tsx' },
    // Loaded by servers. In Docker: the service's name, never localhost
    ssrPublicPath: 'http://catalog:3001/',
  },
  // Loaded by browsers. Images in the server's markup have this address too
  { output: { publicPath: 'https://cdn.example.com/catalog/' } },
);
```

The host then has `ssrServerEntry: 'http://catalog:3001/ssr-remoteEntry.js'`.

Three things to get right:

1. **Add the new files, keep the old ones** for a while. Their names have a hash, and pages or servers that are open still ask for the old ones. `remoteEntry.js` has no hash: serve it with `Cache-Control: no-cache`.
2. **The two JSON files go with `ssr-remoteEntry.js`**, not to the CDN. They describe the markup of that server code.
3. **Restart the hosts after a remote's deploy.** A host's server loads a remote once. Until it restarts it renders the old code, while browsers already run the new one.

## Fonts of a remote in development

The dev servers don't allow other origins to read their files, and a browser asks for that before it uses a font. Load the remote's files through the host, so that they have its origin:

```js
// config/proxy.config.mjs of the host
const proxyConfigByPath = {
  '/catalog/': {
    pathFilter: '/catalog/',
    target: 'http://localhost:3001',
    pathRewrite: { '^/catalog': '' },
  },
};

export default proxyConfigByPath;
```

In SSR mode, [pass it to the server](../../cli/docs/proxy.md#who-reads-the-file) as `proxyConfigByPath`. Then set the addresses:

| App    | Setting                        | Value                                          |
| ------ | ------------------------------ | ---------------------------------------------- |
| Remote | `output.publicPath`            | `http://localhost:3000/catalog/`               |
| Remote | `ssrPublicPath`                | `http://localhost:3001/`                       |
| Host   | `webappEntry` of the remote    | `http://localhost:3000/catalog/remoteEntry.js` |
| Host   | `ssrServerEntry` of the remote | `http://localhost:3001/ssr-remoteEntry.js`     |

## Types of a remote's modules

`Cannot find module 'catalog/ProductList'` is TypeScript's: it doesn't know the remote. Two ways:

**From the remote.** The remote's build writes its types, and the host's dev server downloads them to `@mf-types/`. Tell TypeScript, and add the folder to `.gitignore`:

```json
// tsconfig.json of the host
{
  "extends": [
    "@mainset/dev-stack-fe/tsconfig--bundler",
    "@mainset/dev-stack-fe/tschunk--react"
  ],
  "compilerOptions": {
    "paths": { "*": ["./@mf-types/*"] }
  }
}
```

It needs `typescript` where the app can find it. If the build says `Cannot find module 'typescript/package.json'`, it goes on without types: install the version these packages use, `npm install -D typescript@npm:@typescript/typescript6@^6.0.2`. A production build doesn't download types, so a check on a clean machine needs the second way.

**By hand:**

```ts
// src/@types/catalog.d.ts
declare module 'catalog/ProductList' {
  import type { ComponentType } from 'react';

  export const ProductList: ComponentType;
}
```

To turn the first way off: `pluginOptions: { dts: false }`.

## Develop in Docker

On macOS and Windows a container often doesn't notice changed files. webpack then has to look for changes itself, and takes the files that Module Federation writes for changes of yours. Add the preset `DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK`:

```js
// config/webpack.config.mjs of the remote
import {
  DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK,
  generateModuleFederationWebpackConfig,
} from '@mainset/bundler-webpack/module-federation';

export default generateModuleFederationWebpackConfig(
  {
    name: 'catalog',
    exposes: { './ProductList': './src/product-list.tsx' },
    ssrPublicPath: 'http://catalog:3001/',
    pluginOptions: DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK,
  },
  {
    output: { publicPath: 'http://localhost:3001/' },
    watchOptions: { poll: 1000 },
  },
);
```

A host passes it the same way.

| The preset                                                                 | Because                                                                                           |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Downloads types to `node_modules/.mf-types`: use that folder in `paths`    | `@mf-types` is in the folder shared with your computer. `node_modules` usually has its own volume |
| Turns off the reload of types while you work (`dev.disableHotTypesReload`) | It writes to `.dev-server` in the project, and that can't be changed. Code still reloads          |

## Common mistakes

| You see                                                                                       | Why                                                      | What to do                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Cannot read properties of undefined (reading 'call')`, when the host's server starts         | A static import of a remote                              | `import()`                                                                                                                                                                                  |
| The same, in the browser                                                                      | Two apps have the same `name`                            | Give each its own                                                                                                                                                                           |
| `RUNTIME-006`, `Invalid loadShareSync function call`                                          | A shared library is used before the apps agreed on it    | `src/index.ts` with only an `import()`. On the server: `ssr-server.entry.mts` as above                                                                                                      |
| `RUNTIME-008`, and `ERR_BLOCKED_BY_RESPONSE.NotSameOrigin` in the browser's console           | The remote's CSR dev server refuses other origins        | `devServer.allowedOrigins` in the remote                                                                                                                                                    |
| `RemotePublicPathCheckPlugin: output.publicPath is "/"`                                       | The remote has no address of its own                     | Set `output.publicPath` in the remote                                                                                                                                                       |
| `RemoteStylesheetsPlugin: output.publicPath is "auto"`, and the same of `RemoteScriptsPlugin` | An address is needed for the lists of files              | The same                                                                                                                                                                                    |
| `Module Federation remote "…" has no {ssrServerEntry}`                                        | A variable is missing, or only browsers load this remote | Set it, or `browserOnly: true`                                                                                                                                                              |
| `an SSR host needs …/config/ssr-server.entry.mts`                                             | The file is missing                                      | [Add it](#server-rendering)                                                                                                                                                                 |
| `mf-manifest.json was not emitted`                                                            | `pluginOptions` has `manifest: false`                    | Leave it on in a remote                                                                                                                                                                     |
| `No required version specified and unable to automatically determine one`                     | A shared library is not in the app's `package.json`      | Add it to `dependencies`                                                                                                                                                                    |
| `buildRemoteHeadTags: … unavailable`, in the server's log                                     | The host's server can't reach the remote                 | Check `ssrServerEntry`. If only the lists of files are missing, the page works, unstyled at first. If the remote is down, see [above](#when-a-remote-is-down). The next request tries again |
| `self is not defined` or `window is not defined`, on the host's server                        | A module of the remote uses the browser while it loads   | Use it in an effect. For a library that only needs `self`: `Object.assign(globalThis, { self: globalThis });` as the first line of `ssr-server.entry.mts`                                   |
| `Can't resolve 'bufferutil'` or `'utf-8-validate'`, as a warning in development               | Optional packages of Module Federation's own tools       | Nothing                                                                                                                                                                                     |
| A remote's fonts don't load                                                                   | Browsers ask for permission for fonts of another origin  | Send `Access-Control-Allow-Origin` with the remote's files. In development: [load them through the host](#fonts-of-a-remote-in-development)                                                 |

## Reference

### module-federation

Exports of `@mainset/bundler-webpack/module-federation`. For `config/webpack.config.mjs` only: it brings webpack.

| Export                                                   | What it is                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| `generateModuleFederationWebpackConfig`                  | The whole config: [above](#options)                                |
| `generateModuleFederationCommonWebpackConfigFragment`    | One part of it, for every build                                    |
| `generateModuleFederationWebappWebpackConfigFragment`    | The browser's part                                                 |
| `generateModuleFederationSSRServerWebpackConfigFragment` | The part of a host's server                                        |
| `generateModuleFederationSSRContainerWebpackConfig`      | A remote's third config: its modules for hosts' servers            |
| `DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK`            | [For Docker](#develop-in-docker)                                   |
| `SSR_STYLESHEETS_FILENAME`, `SSR_SCRIPTS_FILENAME`       | `ssr-stylesheets.json` and `ssr-scripts.json`, for a deploy script |

Types:

| Type                                           | What it is                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `ModuleFederationConfig`                       | [The first argument](#modulefederationconfig)                                                      |
| `ModuleFederationRemote`                       | [A remote of a host](#modulefederationremote)                                                      |
| `ModuleFederationSharedConfig`                 | The options of one shared library                                                                  |
| `GenerateModuleFederationWebpackConfigOptions` | The third argument: `{ paths, extend }`                                                            |
| `SSRStylesheetsByExpose`                       | The content of `ssr-stylesheets.json`: an `SSRStylesheet[]` for each exposed module                |
| `SSRStylesheet`                                | `{ href, content }`: the address and the text of a stylesheet                                      |
| `SSRScriptsByExpose`                           | The content of `ssr-scripts.json`: a list of addresses for each exposed module                     |
| `SSRRemote`                                    | What the host's server knows of a remote: `name`, `remoteEntryUrl`, `stylesheetsUrl`, `scriptsUrl` |

### ssr-head

Exports of `@mainset/bundler-webpack/module-federation/ssr-head`. For the host's server: no webpack in it.

| Export                                                             | Returns             | What it does                                                                                                                          |
| ------------------------------------------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `buildRemoteHeadTags()`                                            | `Promise<string[]>` | The `<head>` tags for all remotes the server loads: their styles as `<style data-href="…">`, and a script that preloads their scripts |
| `buildPreloadAfterPaintCode(urls)`                                 | `string`            | The code of that script, without `<script>`: it preloads scripts after the first paint                                                |
| `inlineCriticalCss(html)`, `extractCriticalCss(stylesheets, html)` | `string`            | [Critical CSS](./critical-css.md#functions)                                                                                           |

About `buildRemoteHeadTags`:

- It takes no arguments. The remotes and their addresses are built in from `remotes`.
- It loads each file once per process. That is why hosts restart after a remote's deploy.
- It never throws. A file that is missing (404) is logged once, any other failure on each request until it works.
- It adds every exposed module of every remote to every page. That is right when the host imports all of them at the start. If not, some pages get styles and preloads they don't use.

About the preload script:

- It waits for the first paint, because scripts requested with the HTML compete with fonts and images for the connection.
- It downloads the scripts and doesn't run them: the app runs each when it needs it.
- It is an inline script. A Content Security Policy with `script-src` has to allow it, for example by its hash. In CSR mode the page has plain `<link rel="preload">` tags instead.

### The single generators

For a config that `extend` can't express, for example with a build of your own in the list. Each returns a part to merge, except the last, which returns a whole config. A host in SSR mode:

```js
// config/webpack.config.mjs of the host
import {
  generateEnvBasedWebpackConfig,
  mergeWebpackConfig,
} from '@mainset/bundler-webpack';
import {
  generateModuleFederationCommonWebpackConfigFragment,
  generateModuleFederationSSRServerWebpackConfigFragment,
  generateModuleFederationWebappWebpackConfigFragment,
} from '@mainset/bundler-webpack/module-federation';

const MODULE_FEDERATION_CONFIG = {
  name: 'store',
  remotes: {
    catalog: {
      webappEntry: process.env.CATALOG_URL,
      ssrServerEntry: process.env.CATALOG_SSR_URL,
    },
  },
  shared: { react: { singleton: true }, 'react-dom': { singleton: true } },
};

const [ssrServerConfig, webappConfig] = generateEnvBasedWebpackConfig(
  generateModuleFederationCommonWebpackConfigFragment(MODULE_FEDERATION_CONFIG),
);

export default [
  mergeWebpackConfig(
    ssrServerConfig,
    generateModuleFederationSSRServerWebpackConfigFragment(
      MODULE_FEDERATION_CONFIG,
    ),
  ),
  mergeWebpackConfig(
    webappConfig,
    generateModuleFederationWebappWebpackConfigFragment(
      MODULE_FEDERATION_CONFIG,
    ),
  ),
];
```

A remote leaves its server's config as it is and adds a third one: `generateModuleFederationSSRContainerWebpackConfig(config, MODULE_FEDERATION_CONFIG)`, where `config` is what you passed to `generateEnvBasedWebpackConfig`. In CSR mode there is one config, with the common and the browser's part.

What they set, and why:

| Part          | Sets                                                                    | Because                                                                                                                 |
| ------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Every build   | `output.uniqueName`: the app's `name`                                   | webpack names a global list of loaded files after it. Two apps with one list break each other                           |
|               | `output.strictModuleExceptionHandling`                                  | Without it, an `import()` of a remote that failed once gives an empty module from then on, also when the remote is back |
|               | `watchOptions.ignored`: `node_modules`, `dist`, `.mf`                   | Module Federation writes there on every build. With polling, that starts the next build, without end                    |
| Browser       | `ModuleFederationPlugin` with `experiments.asyncStartup`                | Without it the entry uses shared libraries too early: `RUNTIME-006`                                                     |
|               | `remoteEntry.js`, for a remote                                          | The file hosts load                                                                                                     |
| Host's server | `config/ssr-server.entry.mts` as the entry                              | The server's code uses `react-dom/server` at once, so it has to start after the libraries are agreed on                 |
|               | `eager: true` on every shared library                                   | The server uses them as soon as it starts. It needs both this and `webpackMode: "eager"`                                |
|               | `target: 'async-node'`, `NodeFederationPlugin`, `StreamingTargetPlugin` | They load the remotes' files over HTTP, not from the disk                                                               |
| Container     | `target: false`                                                         | `node` would load the parts of a module from the host's disk                                                            |
|               | `library.type: 'commonjs-module'`                                       | The host's server runs the file as a CommonJS module and reads `module.exports`                                         |
|               | Output in `dist/public`                                                 | The file has to be served                                                                                               |
|               | A hash in the names of the `*.mjs` files                                | A server that runs since before a deploy still gets the files it knows                                                  |
|               | `manifest: false`                                                       | The browser's build writes `mf-manifest.json` in the same folder. Two at once broke the file                            |

### Plugins

The generators add these. They are not exported.

| Plugin                        | In                                | The problem it solves                                                                                                                                                                                          |
| ----------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RemoteStylesheetsPlugin`     | remote, browser's build, SSR      | The remote's CSS arrives only after scripts ran, so the server's markup shows unstyled. It writes `ssr-stylesheets.json`: the CSS each exposed module needs at the start                                       |
| `RemoteScriptsPlugin`         | remote, browser's build, SSR      | The browser finds a remote's scripts one after another. It writes `ssr-scripts.json`, so that they are requested together                                                                                      |
| `PreloadStartupScriptsPlugin` | every app, browser's build        | The same chain in the app itself: entry, `bootstrap`, the app, React. It follows the imports marked `webpackPreload: true` and preloads what they need, shared libraries too                                   |
| `RemotePublicPathCheckPlugin` | remote, browser's build           | Warns when `output.publicPath` is `/`                                                                                                                                                                          |
| `BrowserOnlyRemotesPlugin`    | server's builds                   | Makes the import of a `browserOnly` remote fail at run time. Otherwise webpack looks for a package of that name and stops                                                                                      |
| `SSRDevUpstreamsPlugin`       | host, server's build, development | A host's server keeps the remote's old code. It tells the CLI's dev server which other dev servers to follow                                                                                                   |
| `Utf8ChunkLoadingPlugin`      | host's server, container          | `@module-federation/node` decodes each network packet alone, which breaks a character that is split between two (`��`), and with it hydration. When that is fixed there, a warning says that the plugin can go |

### Porting to another bundler

What to keep when you leave webpack, for example for Vite:

| Behaviour                                                              | Why                                                | Note                                                                                                                                                   |
| ---------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Each app has its own list of loaded files                              | Apps on one page overwrite each other              | Native ES modules have no such list                                                                                                                    |
| An `import()` before shared libraries are used                         | They have to be agreed on first                    | In the browser and on the server                                                                                                                       |
| Full addresses for a remote's files, one for browsers, one for servers | They load on another origin, or in another process | Vite: `base`, and another one for the server's build                                                                                                   |
| A build of the remote that Node loads over HTTP                        | The host's server renders it                       | Check that the new runtime can load parts of a module over HTTP                                                                                        |
| A failed `import()` of a remote is tried again                         | A host's server fails until its restart            | Start the host first, then the remote                                                                                                                  |
| UTF-8 decoded across packets                                           | Broken characters, then hydration errors           | Test it with a long file of non-Latin text                                                                                                             |
| A list of the CSS and scripts each exposed module starts with          | Unstyled markup, scripts found one by one          | From the Module Federation manifest, or Vite's `build.manifest`                                                                                        |
| CSS that is on the page counts as loaded                               | No second download after hydration                 | Learn how the new loader looks for it. webpack: `<link href>` or `<style data-href>`                                                                   |
| Full addresses inside inlined CSS                                      | It is resolved from the page                       |                                                                                                                                                        |
| Start scripts preloaded after the first paint                          | They compete with fonts and images                 | Vite preloads them with the HTML: `build.modulePreload`                                                                                                |
| CSS loaded later comes after the page's stylesheets                    | Its rules have to win                              | Vite adds it to `<head>`, before links at the end of `<body>`                                                                                          |
| Files the tools write don't start a build                              | Endless builds with polling                        | Ignore the folders of the manifest and the types                                                                                                       |
| The host's dev server follows the remotes'                             | The host keeps old code                            | When `MS_CLI__SSR_DEV__UPSTREAMS_FILENAME` is set, write `{ "upstreams": [{ "name", "url" }] }` to a file of that name next to `ssr-server.config.mjs` |

[`inlineCriticalCss`](./critical-css.md) doesn't depend on the bundler. The one `<style>` it makes must not look like a loaded file to the new loader.
