# Plugins of `@mainset/bundler-webpack`

Webpack plugins that aren't specific to Module Federation. Each one is opt-in: an app adds it to
its own config. This document says what each plugin is, which problem it solves, and how to use it.
It also lists the related custom behaviours elsewhere in the package, so the full set can be
reproduced in another bundler.

The Module Federation plugins (remote stylesheets and scripts, startup-script preloads, UTF-8 chunk
loading) are documented in [`../module-federation/README.md`](../module-federation/README.md). The
generators there apply them, so an app never adds them by hand.

## All custom build behaviour, at a glance

| What                                                | Where                                                                                                         | Applied                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `InlineStylesheetsPlugin`                           | [here](#inlinestylesheetsplugin)                                                                              | opt-in, by the app             |
| Async chunk CSS appended to `<body>`                | [below](#related-where-css-loaded-later-goes)                                                                 | always, production builds      |
| `RemoteStylesheetsPlugin`, `RemoteScriptsPlugin`    | [module-federation](../module-federation/README.md#build-plugins)                                             | Module Federation remotes, SSR |
| `PreloadStartupScriptsPlugin`                       | [module-federation](../module-federation/README.md#preloadstartupscriptsplugin)                               | Module Federation apps         |
| `Utf8ChunkLoadingPlugin`                            | [module-federation](../module-federation/README.md#utf8chunkloadingplugin)                                    | Module Federation SSR          |
| `RemotePublicPathCheckPlugin`                       | [module-federation](../module-federation/README.md#generatemodulefederationwebappwebpackconfigfragmentconfig) | Module Federation remotes      |
| `inlineCriticalCss` (a server helper, not a plugin) | [module-federation](../module-federation/README.md#inlinecriticalcsshtml--extractcriticalcssstylesheets-html) | by the SSR host                |

## `InlineStylesheetsPlugin`

[`inline-stylesheets.plugin.mts`](./inline-stylesheets.plugin.mts), exported from
`@mainset/bundler-webpack`.

### Problem

A `<link rel="stylesheet">` in `<head>` blocks rendering: the page can't paint until the file
arrives. When the CSS is on a CDN, the browser must first open a connection to another origin. On a
first visit, that request was the slowest part of the first paint.

### Solution

When html-webpack-plugin builds the page, the plugin swaps the `<link rel="stylesheet">` tags for
the build's own CSS for `<style data-href="URL">` tags holding the file's text. The page paints as
soon as its HTML is in.

- **`data-href` is the URL the `<link>` had.** Before requesting a chunk's CSS, webpack's CSS loader
  (mini-css-extract-plugin) looks for a `<link href>` or `<style data-href>` with that URL. An
  inlined stylesheet is therefore never fetched again.
- **The CSS files are still emitted**, for anything else that asks for them.
- **URLs inside the CSS** (fonts, images) resolve against the page once inlined, not against the
  stylesheet. That works with an absolute `output.publicPath` (our default is `'/'`), which puts
  absolute URLs into the CSS.
- **Only the build's own stylesheets** (those under `publicPath` that exist in the compilation) are
  inlined. Other links are left alone.

### Usage

Add it to the webapp compilation's plugins: it acts only where an HTML page is built.

```js
import { InlineStylesheetsPlugin } from '@mainset/bundler-webpack';

const WEBPACK_CONFIG_FRAGMENT = mergeWebpackConfig(MODULE_FEDERATION_FRAGMENT, {
  plugins: [new InlineStylesheetsPlugin()],
});
```

The app's global stylesheets (`src/styles/global.css` / `global.scss`) become entries of the app's
own page, so they are what gets inlined. They are never part of the modules the app exposes to
other apps.

### Trade-off, and how to remove it

Inlined, the CSS comes with every HTML response, and the browser can't cache it apart from the
page. That's worth it for a small stylesheet on pages that are mostly first visits. With a large
stylesheet, it isn't: inlining `@mainset/ui-core`'s whole stylesheet grew mainset.io's `/en` from
28 KB to 48 KB gzipped.

An SSR page can have both. Its server passes the finished page to
[`inlineCriticalCss`](../module-federation/README.md#inlinecriticalcsshtml--extractcriticalcssstylesheets-html)
(`@mainset/bundler-webpack/module-federation/ssr-head`). That keeps, in one `<style>`, only the
rules the page's markup uses, and links the whole files at the end of `<body>`. `/en` became 15.6 KB
gzipped, with the same first paint. This plugin provides the input: the `<style data-href>` tags
are how `inlineCriticalCss` finds the stylesheets and their URLs.

A CSR page has no server to cut the CSS per request: keep a large stylesheet a `<link>` there (don't
add the plugin).

## Related: where CSS loaded later goes

This one isn't a plugin. In
[`../webpack-config/config-fragments/prod.fragment.mts`](../webpack-config/config-fragments/prod.fragment.mts),
mini-css-extract-plugin's `insert` option appends the CSS of chunks loaded later to `<body>`
(default: `<head>`).

**Problem.** With critical CSS, the page's whole stylesheets are linked at the end of `<body>`. CSS
appended to `<head>` would come _before_ them in the cascade, and lose to their rules of the same
specificity, which it beats on any other page.

**Solution.** Appending to `<body>` puts it after every stylesheet the page already has, wherever
they are. On a page without body links, the order is the same as before. The function is copied
into the browser runtime as text (`toString()`): it must be an arrow function that uses nothing
from its module's scope.

## Porting to another bundler

What to reproduce, independent of webpack:

| Behaviour                                                   | Why                                                      | Notes                                                                                                                                                                                                 |
| ----------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The page's own CSS inlined in the HTML, URL kept on the tag | no render-blocking request for the first paint           | Vite: a `transformIndexHtml` hook (or the SSR template step) can swap the tags. Keep the URL in whatever form the new CSS loader uses to detect an existing stylesheet, or it fetches the file again. |
| Absolute URLs inside the CSS                                | inlined CSS resolves URLs against the page               | an absolute `base`/public path.                                                                                                                                                                       |
| CSS loaded later inserted after the page's stylesheets      | cascade order when the full files are linked in `<body>` | check where the new runtime inserts lazy CSS (Vite's preload helper appends to `<head>`).                                                                                                             |
