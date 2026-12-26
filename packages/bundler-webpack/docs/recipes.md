# Recipes

Complete configs for common tasks, ready to paste.

Each one is a whole `config/webpack.config.mjs`. To use several, put their options together: [how they are merged](./configuration.md#how-your-config-is-merged).

## Absolute imports from src

`import { Page } from 'pages/page'` instead of `'../../pages/page'`:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';
import { runtimePathById } from '@mainset/cli/runtime';

export default generateEnvBasedWebpackConfig({
  resolve: { modules: [runtimePathById.src] },
});
```

```json
// tsconfig.json
{
  "extends": [
    "@mainset/dev-stack-fe/tsconfig--bundler",
    "@mainset/dev-stack-fe/tschunk--react"
  ],
  "compilerOptions": {
    "paths": { "*": ["./src/*"] }
  }
}
```

A package in `node_modules` wins over a folder of the same name in `src`.

For a prefix (`@/pages/page`), use `resolve: { alias: { '@': runtimePathById.src } }` and `"paths": { "@/*": ["./src/*"] }`.

## A CDN, or a path under the domain

`output.publicPath` is the address of the browser's files. It ends with a slash.

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig({
  output: { publicPath: process.env.PUBLIC_PATH || '/' },
});
```

```bash
PUBLIC_PATH=https://cdn.example.com/my-app/ ms-cli web-app --exec build
```

- CDN: upload the content of `dist/public` (SSR) or `dist` (CSR) there. The page itself still comes from your server. The CDN has to allow other origins (`Access-Control-Allow-Origin`) for fonts.
- A path, such as `/shop/`: the server has to serve the files at it. CSR: [Serve the app under a path](../../cli/docs/production.md#serve-the-app-under-a-path). SSR:

```ts
// config/ssr-server.config.mts
import { runtimePathById } from '@mainset/cli/runtime';
import type { SSRConfigParams } from '@mainset/cli/ssr-server';
import path from 'path';

import { renderPage } from '../src/render-page';

const ssrServerConfig: SSRConfigParams = {
  serveStatics: [
    {
      rootPath: path.join(runtimePathById.dist, 'public'),
      publicPath: '/shop',
    },
  ],
  renderSSRContentByPath: {
    '/shop{/*any}': async ({ reqUrl }) => ({ html: await renderPage(reqUrl) }),
  },
};

export default ssrServerConfig;
```

The address is fixed when you build. Your code can read it as `__webpack_public_path__`, for a router's base path for example. In TypeScript, declare it: `declare const __webpack_public_path__: string;`.

## Values fixed when you build

```js
// config/webpack.config.mjs
import {
  BuildConstantsPlugin,
  generateEnvBasedWebpackConfig,
} from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig({
  plugins: [
    new BuildConstantsPlugin({
      API_URL: process.env.API_URL ?? 'http://localhost:4000',
    }),
  ],
});
```

```ts
// src/@types/build-constants.d.ts
declare const API_URL: string;
```

> [!WARNING]
> The values are in the browser's files, where anyone can read them. Never a password, a private key or a secret token.

The code reads `API_URL`. More: [`BuildConstantsPlugin`](./plugins.md#buildconstantsplugin).

## Tailwind

```bash
npm install -D tailwindcss @tailwindcss/postcss
```

```js
// config/postcss.config.mjs
import tailwindcss from '@tailwindcss/postcss';

export default { plugins: [tailwindcss()] };
```

```css
/* src/styles/global.css */
@import 'tailwindcss';

@theme {
  --color-brand: #0a7d5a;
}
```

`className="p-4 text-brand"` works now, on the server too. No webpack config is needed. Use a `.css` file: Tailwind 4 is not made for Sass. It needs Chrome 111, Safari 16.4 and Firefox 128 or later, whatever your [list of browsers](./browsers.md) says.

## Another entry or HTML template

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';
import { runtimePathById } from '@mainset/cli/runtime';
import path from 'node:path';

export default generateEnvBasedWebpackConfig(
  {},
  {
    paths: {
      ssrEntry: path.join(runtimePathById.src, 'browser/start.tsx'),
      csrEntry: path.join(runtimePathById.src, 'browser/start.tsx'),
      htmlTemplate: path.join(runtimePathById.src, 'browser/page.html'),
    },
  },
);
```

`ssrEntry` is used in SSR mode and `csrEntry` in CSR mode. [All fields](./configuration.md#files-a-build-looks-for).

## Change only the server's build

Keep a package out of the server's file, for example one with native code, and get source maps for its errors:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig(
  {},
  {
    extend: {
      ssrServer: { devtool: 'source-map', externals: ['sharp'] },
    },
  },
);
```

- A package in `externals` is loaded from `node_modules` when the server runs. List it in `dependencies` and install it in production.
- Node uses source maps only when told: `NODE_OPTIONS=--enable-source-maps ms-cli web-app --exec serve-static`.

## Source maps in production

The browser's production build has none. To get them:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig(
  {},
  { extend: { webapp: { devtool: 'hidden-source-map' } } },
);
```

This writes `.map` files, but the scripts don't name them. Give them to your error tracker and don't deploy them: they hold your source code. With `source-map`, browsers find them too.

## Replace a rule of the preset

A rule you add doesn't replace the preset's: a file goes through both. Change the preset's rule with a function instead. Here, images up to 4 KB go into the code as `data:` URLs:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

const isImageRule = (rule) => rule.test.test('photo.png');

const inlineSmallImages = (config) => ({
  ...config,
  module: {
    ...config.module,
    rules: config.module.rules.map((rule) =>
      isImageRule(rule)
        ? {
            ...rule,
            type: 'asset',
            parser: { dataUrlCondition: { maxSize: 4 * 1024 } },
          }
        : rule,
    ),
  },
});

export default generateEnvBasedWebpackConfig(
  {},
  // Both builds: the server's markup has to have the same images
  { extend: { webapp: inlineSmallImages, ssrServer: inlineSmallImages } },
);
```

`rule.test.test('photo.png')` finds a rule by a file it is for. To take the rule out: `config.module.rules.filter((rule) => !isImageRule(rule))`, then add your own.

## A plugin of webpack itself

webpack is not a dependency of your project, so `import webpack from 'webpack'` may fail. A plugin gets it from `compiler.webpack`:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

const BANNER_PLUGIN = {
  apply: (compiler) =>
    new compiler.webpack.BannerPlugin({ banner: 'My app' }).apply(compiler),
};

export default generateEnvBasedWebpackConfig(
  {},
  { extend: { webapp: { plugins: [BANNER_PLUGIN] } } },
);
```

## A Babel plugin

Add a Babel config to the project's root. It is used together with the preset's, for your code in both builds:

```js
// babel.config.mjs
export default {
  plugins: ['babel-plugin-react-compiler'],
};
```

Leave out presets for JavaScript, React and TypeScript: they are there already.

## Change the dev server

These options are for `--serveMode csr`: they are [webpack-dev-server's](https://webpack.js.org/configuration/dev-server/).

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig({
  devServer: {
    // Only this computer can open it. Default: everyone on your network
    host: '127.0.0.1',
    // Other names it may be opened by, from your hosts file for example
    allowedHosts: ['my-app.test'],
    client: { overlay: { errors: true, warnings: false } },
    headers: { 'X-Robots-Tag': 'noindex' },
  },
});
```

The port is the variable `PORT`. Requests to an API: [`config/proxy.config.mjs`](../../cli/docs/proxy.md), which the production servers read too.

In Docker on macOS and Windows, a change of a file may not reach the container. Then webpack has to look for changes itself, in both modes: `generateEnvBasedWebpackConfig({ watchOptions: { poll: 1000 } })`.

## See what is in the bundle

Write webpack's report of the browser's build to a file:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';
import { runtimePathById } from '@mainset/cli/runtime';
import fs from 'node:fs';
import path from 'node:path';

const STATS_FILE_PLUGIN = {
  apply: (compiler) =>
    compiler.hooks.done.tap('StatsFilePlugin', (stats) => {
      fs.writeFileSync(
        path.join(runtimePathById.root, 'stats.json'),
        JSON.stringify(stats.toJson()),
      );
    }),
};

export default generateEnvBasedWebpackConfig(
  {},
  {
    extend: {
      webapp: { plugins: process.env.ANALYZE ? [STATS_FILE_PLUGIN] : [] },
    },
  },
);
```

```bash
ANALYZE=1 npm run build
npx webpack-bundle-analyzer stats.json dist/public/js   # CSR: dist/js
```

The second command opens a map of every file and package, by size. A large package that only one page needs: load it with `import()`, and it leaves the `vendors` file.

## A package that brings the app

Your package has the entry, the template and the server, and projects add only their content. Point `paths` at the package's own files:

```js
// webpack.mjs of the package "my-app-engine"
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';
import { fileURLToPath } from 'node:url';

const getAppFilePath = (fileName) =>
  fileURLToPath(new URL(`./app/${fileName}`, import.meta.url));

export const generateAppWebpackConfig = (config, options = {}) =>
  generateEnvBasedWebpackConfig(config, {
    ...options,
    paths: {
      ssrEntry: getAppFilePath('index.ssr.js'),
      csrEntry: getAppFilePath('index.csr.js'),
      htmlTemplate: getAppFilePath('index.template.html'),
      ssrServerConfig: getAppFilePath('ssr-server.config.mjs'),
      globalStyles: [getAppFilePath('global.css')],
      ...options.paths,
    },
  });
```

```js
// config/webpack.config.mjs of a project
import { generateAppWebpackConfig } from 'my-app-engine/webpack';

export default generateAppWebpackConfig();
```

The package has to ship JavaScript, without JSX: Babel doesn't touch `node_modules`. Stylesheets and images work as in an app. `public/` and `config/postcss.config.*` are always the project's.
