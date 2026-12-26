# @mainset/bundler-webpack

webpack presets for web apps: server and client rendering, TypeScript, React, SCSS, images, and Module Federation.

## Install

```bash
npm install -D @mainset/cli @mainset/dev-stack-fe @mainset/bundler-webpack
```

`@mainset/cli` has the command that starts the builds, `ms-cli`. webpack, Babel, Sass and PostCSS come with this package: install none of them yourself.

For a new React app with everything set up, run `npx @mainset/cli init my-app` instead.

## Quick start

An app that renders in the browser needs two files and no config:

```html
<!-- src/index.template.html -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>My app</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
```

```ts
// src/index.ts
document.getElementById('root')!.textContent = 'Hello';
```

```json
{
  "type": "module",
  "scripts": {
    "dev": "cross-env NODE_ENV=development ms-cli web-app --exec serve --serveMode csr",
    "build": "ms-cli web-app --exec build --serveMode csr",
    "serve": "ms-cli web-app --exec serve-static --serveMode csr"
  }
}
```

`cross-env` is a package too: `npm install -D cross-env`. `npm run dev` opens the app at http://localhost:3000, `npm run build` writes it to `dist`.

Without `--serveMode csr` the pages are rendered on the server. That needs one more file: [Server rendering](../cli/docs/ssr-server.md).

To change a build, add `config/webpack.config.mjs`:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig({
  output: { publicPath: 'https://cdn.example.com/my-app/' },
});
```

To import styles and images in TypeScript, add their types once:

```ts
// src/@types/bundler-webpack.d.ts
import '@mainset/bundler-webpack/global-types';
```

## Documentation

| Page                                             | What is in it                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------ |
| [Configuration](./docs/configuration.md)         | The files a build looks for, `config/webpack.config.mjs`, everything the presets set |
| [Styles and assets](./docs/styles-and-assets.md) | SCSS, CSS Modules, PostCSS, images, fonts, SVG, the `public` folder                  |
| [Browsers](./docs/browsers.md)                   | Which browsers the output runs in, and how to choose them                            |
| [Recipes](./docs/recipes.md)                     | Absolute imports, a CDN, constants, Tailwind, another entry, dev server, bundle size |
| [Plugins](./docs/plugins.md)                     | Values fixed when you build, styles inside the page                                  |
| [Critical CSS](./docs/critical-css.md)           | Put only the CSS a page uses into its HTML, for server-rendered apps                 |
| [Module Federation](./docs/module-federation.md) | Load parts of a page from other apps, with server rendering                          |

The commands and their options: [`ms-cli web-app`](../cli/docs/web-app.md).

For an AI agent, all of it in one file: https://mainset.io/en/docs/bundler-webpack/llms-full.txt

## Requirements

- Node 26.15.1 or later.
- `@mainset/cli` 0.10 or later and `@mainset/dev-stack-fe` 0.3 or later, both below 1.0. They are peer dependencies.

## License

[CC BY-NC 4.0](./LICENSE): free to use and change with attribution, for non-commercial purposes.
