# Critical CSS

Put only the CSS a page uses into its HTML and load the rest after it, so that a server-rendered page paints with its first response.

Two steps: the build puts the whole stylesheets into the page, and the server cuts them down for each request.

```js
// config/webpack.config.mjs
import {
  InlineStylesheetsPlugin,
  generateEnvBasedWebpackConfig,
} from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig(
  {},
  { extend: { webapp: { plugins: [new InlineStylesheetsPlugin()] } } },
);
```

```ts
// config/ssr-server.config.mts
import { inlineCriticalCss } from '@mainset/bundler-webpack/module-federation/ssr-head';
import { runtimePathById } from '@mainset/cli/runtime';
import {
  type SSRConfigParams,
  readHtmlTemplate,
  renderHtmlTemplate,
} from '@mainset/cli/ssr-server';
import path from 'path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { App } from '../src/app';

const ssrServerConfig: SSRConfigParams = {
  serveStatics: [{ rootPath: path.join(runtimePathById.dist, 'public') }],
  renderSSRContentByPath: {
    '/{*any}': async () => {
      const page = renderHtmlTemplate(await readHtmlTemplate(), {
        rootId: 'root',
        html: renderToString(createElement(App)),
      });

      // Last, on the finished page: it reads the markup
      return { html: inlineCriticalCss(page) };
    },
  },
};

export default ssrServerConfig;
```

It works in every server-rendered app. Module Federation, which is in the name of the entry, is not needed.

## When it is worth it

The larger the stylesheet and the smaller the part one page uses, the more it helps. An example: with a design system of 187 KB of CSS, a page of 48 KB (gzipped, all styles inside) became 15.6 KB, with the same first paint.

A small stylesheet doesn't need it: [`InlineStylesheetsPlugin`](./plugins.md#inlinestylesheetsplugin) alone is enough.

## What the page becomes

```html
<head>
  <style>
    /* only the rules this page uses */
  </style>
</head>
<body>
  <div id="root">…</div>
  <link rel="stylesheet" href="/css/main.92109d23.min.css" />
</body>
```

- All the `<style data-href="…">` of the page become one `<style>`.
- Each whole file is linked at the end of `<body>`. There it doesn't hold the first paint, the browser caches it, and it styles what appears later: dialogs, menus, the next page.
- The scripts of the page run after those files have loaded, so the app starts fully styled.
- Styles that come with an `import()` are added after these links, so they still win over them.
- Nothing is loaded by an inline script. A Content Security Policy has to allow inline styles only (`style-src`).

A page without `<style data-href>` is returned as it is. That is so in development, where the styles are in the scripts.

## Which rules stay

| Part of the CSS                                                       | It stays when                                                                      |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| A selector with classes, `.card .title`                               | every class is somewhere in the page's `class` attributes                          |
| `:is(.a, .b)`, `:where(.a, .b)`                                       | one of the classes is there                                                        |
| `:not(.a)`, `:nth-child(2 of .a)`                                     | always: the class in it is not required                                            |
| Without a class: `body`, `[data-theme='dark']`, `:root`, `@font-face` | always                                                                             |
| `@media`, `@supports`, `@layer`                                       | something inside stays                                                             |
| A custom property, `--gap`                                            | a rule that stays, or a `style` attribute, reads it. Also through another property |
| `@keyframes`                                                          | a rule that stays uses the animation                                               |
| Anything that can't be parsed                                         | always                                                                             |

It can keep too much, never too little. Classes that only scripts add are not on the page yet: the linked files bring their styles.

Why not at build time: names are put together when the code runs, and what only the browser shows, such as a dialog, is not in the server's HTML.

Each stylesheet is parsed once per process, the last 64 are kept. A page then takes about 2 ms with 1500 rules.

## Functions

From `@mainset/bundler-webpack/module-federation/ssr-head`. They run in your server and bring no webpack into it.

| Function                                | Returns  | Meaning                                                                                           |
| --------------------------------------- | -------- | ------------------------------------------------------------------------------------------------- |
| `inlineCriticalCss(html)`               | `string` | The page, changed as above                                                                        |
| `extractCriticalCss(stylesheets, html)` | `string` | Only the CSS: `stylesheets` is an array of CSS texts. For a page you put together in your own way |

`buildRemoteHeadTags` and `buildPreloadAfterPaintCode`, from the same entry, are for [Module Federation](./module-federation.md#ssr-head). The styles that `buildRemoteHeadTags` adds are cut down too: call `inlineCriticalCss` after it.

## Common mistakes

| You see                                          | Why                                                                         | What to do                                          |
| ------------------------------------------------ | --------------------------------------------------------------------------- | --------------------------------------------------- |
| The page is the same as before                   | No `<style data-href>` in it: a development build, or the plugin is missing | Build for production, add `InlineStylesheetsPlugin` |
| Parts of the page have no styles until it loads  | The function got the template before the app's markup was in it             | Call it last                                        |
| No styles at all, and an error about `style-src` | The Content Security Policy blocks inline styles                            | Allow them, or link the stylesheets                 |
