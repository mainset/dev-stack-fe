# Plugins

Two webpack plugins you can add to a build: one gives your code values fixed at build time, the other puts the page's styles into its HTML.

```js
// config/webpack.config.mjs
import {
  BuildConstantsPlugin,
  InlineStylesheetsPlugin,
  generateEnvBasedWebpackConfig,
} from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig(
  // Both builds: the server's code reads the constants too
  { plugins: [new BuildConstantsPlugin({ APP_VERSION: '1.4.0' })] },
  // The browser's build: the one that makes the page
  { extend: { webapp: { plugins: [new InlineStylesheetsPlugin()] } } },
);
```

## BuildConstantsPlugin

`new BuildConstantsPlugin(valueByName)` replaces names in your code with values, while it is built.

| Key                                                                                | Value: a `BuildConstantValue`                                                  |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| The name, as the code writes it. Also one with dots, such as `process.env.API_URL` | A string, number, boolean, `null`, `undefined`, or an array or object of these |

```js
// config/webpack.config.mjs
import {
  BuildConstantsPlugin,
  generateEnvBasedWebpackConfig,
} from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig({
  plugins: [
    new BuildConstantsPlugin({
      API_URL: process.env.API_URL,
      FEATURES: { newCheckout: process.env.NEW_CHECKOUT === 'true' },
    }),
  ],
});
```

```ts
// src/@types/build-constants.d.ts
declare const API_URL: string | undefined;
declare const FEATURES: { newCheckout: boolean };
```

```ts
// src/orders.ts
export const fetchOrders = () => fetch(`${API_URL}/orders`);
```

- A value is a value: strings need no extra quotes, unlike with webpack's `DefinePlugin`, which does the work inside.
- `process.env` in this file includes the project's [`.env`](../../cli/docs/environment.md#the-env-file).
- A branch that a constant switches off (`if (FEATURES.newCheckout)`) is removed from the production build.
- A variable that is missing when you build becomes `undefined`. It doesn't fail the build. Give a default, or check it in the config.

> [!WARNING]
> The values are in the browser's files, where anyone can read them. Never a password, a private key or a secret token.

## InlineStylesheetsPlugin

The page can't paint before its `<link rel="stylesheet">` files arrive. On a CDN, that is also a new connection. `new InlineStylesheetsPlugin()` puts the text of those files into the page, so it paints as soon as the HTML is there. It has no options.

```html
<!-- without -->
<link href="/css/main.92109d23.min.css" rel="stylesheet" />

<!-- with -->
<style data-href="/css/main.92109d23.min.css">
  body {
    margin: 0;
  }
</style>
```

| What happens to                   |                                                                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| The `.css` files                  | Still written, for anything else that asks for them                                                                                |
| A later request for the same file | None: webpack finds the address in `data-href` and takes the file as loaded                                                        |
| Fonts and images in the CSS       | Work, because `output.publicPath` starts with `/` or a domain. A relative one breaks: it would be resolved from the page's address |
| Links to other stylesheets        | Stay as they are                                                                                                                   |
| Development                       | Nothing changes: there are no `.css` files                                                                                         |
| A Content Security Policy         | `style-src` has to allow inline styles                                                                                             |

**When to use it.** The styles now come with every page, and the browser can't cache them apart from it. That is good for a small stylesheet, and for pages that are mostly a visitor's first. For a large stylesheet:

- A server-rendered app: add [`inlineCriticalCss`](./critical-css.md) on the server. It keeps only the rules a page uses.
- A client-rendered app: leave the plugin out.
