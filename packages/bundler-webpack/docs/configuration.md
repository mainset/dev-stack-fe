# Configuration

The files a build looks for, how to change its webpack config, and everything the presets set for you.

No config file is needed: with the files below in place, `ms-cli web-app` builds and serves the app. To change something, add this one:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig({
  output: { publicPath: '/shop/' },
});
```

The name and the place are fixed. Another file: `ms-cli web-app --config <path>`.

## Files a build looks for

These are the fields of `WebAppPaths`:

| Field             | Default                                                          | Mode | What it is                                                                                  |
| ----------------- | ---------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------- |
| `ssrEntry`        | `src/index.ssr.ts`, else `src/index.ts`                          | SSR  | The browser's entry when pages are rendered on the server                                   |
| `csrEntry`        | `src/index.csr.ts`, else `src/index.ts`                          | CSR  | The browser's entry when pages are rendered in the browser                                  |
| `htmlTemplate`    | `src/index.template.html`                                        | both | The page's HTML. The build adds the scripts and styles                                      |
| `ssrServerConfig` | `config/ssr-server.config.mts`                                   | SSR  | The app's server: [Server rendering](../../cli/docs/ssr-server.md)                          |
| `globalStyles`    | `src/styles/global.css`, `src/styles/global.scss`, if they exist | both | A list. [Loaded before the app's code](./styles-and-assets.md#global-styles), in this order |

Two more are optional and have no field:

| File or folder                             | What it is                                                                       |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| `public/`                                  | [Copied into the build](./styles-and-assets.md#the-public-folder) as it is       |
| `config/postcss.config.cjs`, `.mjs`, `.js` | [PostCSS plugins](./styles-and-assets.md#postcss). The first that exists is used |

`config/proxy.config.mjs` and `.env` belong to the CLI: [Proxy](../../cli/docs/proxy.md), [Environment variables](../../cli/docs/environment.md).

## generateEnvBasedWebpackConfig

```ts
generateEnvBasedWebpackConfig(config?, { paths?, extend? }?)
```

| Argument           | Type                     | Default         | Meaning                                                                                            |
| ------------------ | ------------------------ | --------------- | -------------------------------------------------------------------------------------------------- |
| `config`           | `WebAppWebpackConfig`    | `{}`            | Merged into every build. Any webpack option, and the dev server's options in `devServer`           |
| `paths`            | `Partial<WebAppPaths>`   | the files above | Other places for them, as absolute paths. A field you leave out, or `undefined`, keeps its default |
| `extend.webapp`    | `WebpackConfigExtension` | none            | For the browser's build only, in both modes                                                        |
| `extend.ssrServer` | `WebpackConfigExtension` | none            | For the server's build only. Not used in CSR mode                                                  |

What it returns depends on the mode and on `NODE_ENV`, which `ms-cli` sets before it reads the file:

| `--serveMode` | Returns                                                                            |
| ------------- | ---------------------------------------------------------------------------------- |
| `ssr`         | An array: `[server, browser]`                                                      |
| `csr`         | One config, the browser's. `devServer` is in it for the build too, and is not used |

### How your config is merged

[webpack-merge](https://github.com/survivejs/webpack-merge) does it: objects are merged at every level, lists are joined (yours after the preset's), any other value replaces the preset's. The order is: preset, `config`, then `extend`.

An extension is one of two things:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig(
  {},
  {
    extend: {
      // An object: merged, as above
      webapp: { devtool: 'source-map' },
      // A function: gets the config and returns the final one. For what a merge
      // can't do: take something out, or replace a list
      ssrServer: (config) => ({
        ...config,
        optimization: { ...config.optimization, minimize: false },
      }),
    },
  },
);
```

A file that matches two rules goes through both. To handle a kind of file in your own way, [take the preset's rule out](./recipes.md#replace-a-rule-of-the-preset) first.

After all that, the server's build gets the browser's `output.publicPath` for the URLs of images, and for `__webpack_public_path__` in your code. Its own `output.publicPath` is always `auto`: the server loads its own files from its folder. In CSR mode the dev server's page follows `output.publicPath` too.

### mergeWebpackConfig

webpack-merge's `merge`, so that you don't have to install it. Use it to put your own parts together:

```js
// config/webpack.config.mjs
import {
  generateEnvBasedWebpackConfig,
  mergeWebpackConfig,
} from '@mainset/bundler-webpack';
import { runtimePathById } from '@mainset/cli/runtime';

const ALIASES = { resolve: { alias: { '@': runtimePathById.src } } };
const CDN = { output: { publicPath: 'https://cdn.example.com/' } };

export default generateEnvBasedWebpackConfig(
  mergeWebpackConfig(ALIASES, process.env.CI ? CDN : {}),
);
```

### resolveWebAppPaths

`resolveWebAppPaths(overrides?)` returns the full `WebAppPaths`, with your overrides in place of the defaults. Use it to add to a default instead of replacing it:

```js
// config/webpack.config.mjs
import {
  generateEnvBasedWebpackConfig,
  resolveWebAppPaths,
} from '@mainset/bundler-webpack';
import { runtimePathById } from '@mainset/cli/runtime';
import path from 'node:path';

export default generateEnvBasedWebpackConfig(
  {},
  {
    paths: {
      globalStyles: [
        path.join(runtimePathById.src, 'styles/reset.css'),
        ...resolveWebAppPaths().globalStyles,
      ],
    },
  },
);
```

### Types

| Type                           | What it is                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `WebAppWebpackConfig`          | webpack's `Configuration`, with the dev server's options in `devServer`         |
| `WebpackConfigExtension`       | `WebAppWebpackConfig`, or a function `(config: Configuration) => Configuration` |
| `GenerateWebpackConfigOptions` | The second argument: `{ paths, extend }`                                        |
| `WebAppPaths`                  | The table [above](#files-a-build-looks-for)                                     |
| `BuildConstantValue`           | A value of [`BuildConstantsPlugin`](./plugins.md#buildconstantsplugin)          |

The config file itself is JavaScript. An editor checks it when you add a comment:

```js
/** @type {import('@mainset/bundler-webpack').GenerateWebpackConfigOptions} */
const OPTIONS = { extend: { webapp: { devtool: 'source-map' } } };
```

## What the presets set

### Output

| What                              | Production                                           | Development                              |
| --------------------------------- | ---------------------------------------------------- | ---------------------------------------- |
| Folder, CSR                       | `dist`, the page is `index.html`                     | in memory with `serve`                   |
| Folder, SSR                       | `dist/public`, the page is `server.html`             | the same                                 |
| Server's file, SSR                | `dist/private/ssr-server.config.mjs`                 | the same                                 |
| Scripts of the page               | `js/[name].[contenthash:8].min.js`                   | `js/[name].js`                           |
| Scripts loaded later (`import()`) | `js/[id].[contenthash:8].min.js`                     | `js/[id].js`                             |
| Styles                            | `css/[name].[contenthash:8].min.css`, or `css/[id]…` | no files: `<style>` tags the scripts add |
| Images                            | `assets/images/[name].[contenthash:8][ext]`          | the same                                 |
| Fonts                             | `assets/fonts/[name].[contenthash:8][ext]`           | the same                                 |

A name with a hash changes only when the content of that file changes. So browsers can keep `js`, `css` and `assets` forever. The page and the files of `public/` have no hash.

### Options

| Option              | Browser's build                                                                                 | Server's build               |
| ------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------- |
| `mode`              | `NODE_ENV`                                                                                      | `NODE_ENV`                   |
| `devtool`           | production: no source maps. Development: `inline-source-map`                                    | the same                     |
| `target`            | webpack's default, or the project's [list of browsers](./browsers.md)                           | `node`                       |
| `output.publicPath` | `/`                                                                                             | `auto`                       |
| `output.module`     | not set: classic scripts with `defer`                                                           | `true`: an ES module         |
| Minified by         | Terser and cssnano, in production                                                               | Terser, in production        |
| `node_modules`      | What the page needs to start: the `vendors` file. What only an `import()` needs: loaded with it | Built into the server's file |

`publicPath` is `/` and not webpack's `auto` because `auto` writes relative addresses into the page: at `/a/b` the browser would ask for `/a/js/main.js`.

### Imports

| Option                   | Value                                                                          |
| ------------------------ | ------------------------------------------------------------------------------ |
| `resolve.modules`        | `node_modules`                                                                 |
| `resolve.extensions`     | `.js`, `.mjs`, `.json`, `.ts`, `.tsx`, `.jsx`, `.mts`: you can leave these out |
| `resolve.extensionAlias` | `.js` also finds `.ts` and `.tsx`, `.jsx` finds `.tsx`, `.mjs` finds `.mts`    |

### Rules

| Files                                                          | Browser's build                           | Server's build                  |
| -------------------------------------------------------------- | ----------------------------------------- | ------------------------------- |
| `.ts` `.mts` `.tsx` `.js` `.mjs` `.jsx`, not in `node_modules` | Babel, for [your browsers](./browsers.md) | Babel, for the Node that builds |
| `.module.css` `.module.scss` `.module.sass`                    | Sass, PostCSS, CSS Modules                | the class names only            |
| other `.css` `.scss` `.sass`                                   | Sass, PostCSS                             | nothing                         |
| `.avif` `.gif` `.ico` `.jpg` `.jpeg` `.png` `.svg` `.webp`     | a file and its URL                        | the same URL                    |
| `.source.svg`                                                  | the file's text                           | the file's text                 |
| `.woff` `.woff2` `.eot` `.ttf` `.otf`                          | a file and its URL                        | nothing                         |
| `.json`                                                        | its content                               | its content                     |

JSX needs no `import React`. Babel removes the types and never checks them: run `ms-cli source-code --exec check` for that.

A `babel.config.mjs` in the project's root is used as well: its plugins are added to the ones above, in both builds.

### Dev server

CSR mode only. The SSR dev server is [the CLI's](../../cli/docs/ssr-server.md#the-dev-server), and ignores `devServer`.

| `devServer` option   | Value                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------- |
| `port`               | `PORT`, or 3000                                                                         |
| `static`             | `false`: only the build is served, and `public/` with it. Never your source or settings |
| `historyApiFallback` | on: a page URL that matches no file gets the page, from under `output.publicPath`       |
| `hot`                | `true`                                                                                  |
| `proxy`              | The rules of [`config/proxy.config.mjs`](../../cli/docs/proxy.md)                       |

[More options](./recipes.md#change-the-dev-server).

## Common mistakes

| You see                                                                   | Why                                                            | What to do                                                                               |
| ------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `Can't resolve '…/config/ssr-server.config.mts'`                          | The default mode is SSR                                        | [Write it](../../cli/docs/ssr-server.md), or add `--serveMode csr`                       |
| `Can't resolve '…/src/index.ts'`, and you have `index.tsx`                | The entry's extension is `.ts`                                 | Rename it, or set `paths.ssrEntry` and `paths.csrEntry`                                  |
| `Can't resolve '…/src/index.template.html'`                               | The page's HTML is missing                                     | Add it, or set `paths.htmlTemplate`                                                      |
| `Unknown MS_CLI__WEBPACK_SERVE_MODE: undefined. Expected 'ssr' or 'csr'.` | webpack was started directly                                   | Use `ms-cli web-app`                                                                     |
| `Cannot find module '…/dist/private/ssr-server.config.mjs'` after a build | `extend.ssrServer` changed `output.path` or the file name      | Leave them: the CLI starts that file                                                     |
| `You may need an appropriate loader to handle this file type`             | No rule for this kind of file, or TypeScript in `node_modules` | [Add a rule](./styles-and-assets.md#other-kinds-of-files). Packages must ship JavaScript |
| A change in the config does nothing                                       | It is read once                                                | Restart the dev server                                                                   |
