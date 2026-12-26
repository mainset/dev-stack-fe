# Styles and assets

Import styles, images, fonts and SVG from your code, and add files that are copied as they are.

```tsx
// src/card.tsx
import * as styles from './card.module.scss';
import photoUrl from './photo.jpg';

export const Card = () => (
  <article className={styles.card}>
    <img className={styles['card__photo']} src={photoUrl} alt="" />
  </article>
);
```

```scss
// src/card.module.scss
.card {
  padding: 1rem;

  &__photo {
    width: 100%;
  }
}
```

TypeScript needs the types of these imports, once in a project:

```ts
// src/@types/bundler-webpack.d.ts
import '@mainset/bundler-webpack/global-types';
```

## What an import gives

| Import                                                             | You get                                             | On the server        |
| ------------------------------------------------------------------ | --------------------------------------------------- | -------------------- |
| `*.module.css`, `*.module.scss`, `*.module.sass`                   | the class names                                     | the same class names |
| other `*.css`, `*.scss`, `*.sass`                                  | nothing: `import './page.scss'` adds it to the page | nothing              |
| `*.avif` `*.gif` `*.ico` `*.jpeg` `*.jpg` `*.png` `*.svg` `*.webp` | the file's URL                                      | the same URL         |
| `*.source.svg`                                                     | the SVG's markup, as text                           | the same text        |

`@mainset/bundler-webpack/global-types` declares all of these, and types `process.env.NODE_ENV`, the only variable of `process.env` that exists in the browser.

## CSS Modules

A file named `*.module.*` is a CSS Module: its class names become unique, so two files can both have `.title`.

Import it with `* as`. The other forms fail in one place or the other:

| Import                                         | Type check                             | Build                                                                                         |
| ---------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------- |
| `import * as styles from './card.module.scss'` | passes                                 | works                                                                                         |
| `import { card } from './card.module.scss'`    | fails: `has no exported member 'card'` | works                                                                                         |
| `import styles from './card.module.scss'`      | passes                                 | a warning, `export 'default' (imported as 'styles') was not found`, and an error when it runs |

- A name with a dash: `styles['card-title']`. Names are never changed to camel case.
- A class the file doesn't have is `undefined`. TypeScript doesn't know the names, so it can't warn.
- A class can't be named `default`.

| `NODE_ENV`    | `.card` becomes                                                                 |
| ------------- | ------------------------------------------------------------------------------- |
| `production`  | a hash, `gaip2Yz_QSLJDBQSVZ1d`                                                  |
| `development` | the name and a short hash, `card--gaip2`, to find it in the browser's inspector |

The server's build gives the same names, so the markup matches.

## Global styles

`src/styles/global.css` and `src/styles/global.scss` are loaded first, before the app's code, if they exist. No import is needed. With both, the `.css` comes first. Put there a CSS reset, custom properties and `@font-face`.

```scss
// src/styles/global.scss
@use './reset';

:root {
  --color-text: #1c1c1c;
}

body {
  margin: 0;
  color: var(--color-text);
}
```

Class names in any file that is not `*.module.*` stay as you write them. To load other files, or more of them, set [`paths.globalStyles`](./configuration.md#resolvewebapppaths).

## Sass

`@use 'some-package/theme'` finds a file in `node_modules`, with no `~` before the name. Sass is part of this package.

`.css` files go through Sass too, as plain CSS.

## Where the styles go

| Build       | Styles are                                                                                                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production  | `.css` files, minified. The page links those it starts with. A part loaded with `import()` brings its own, added at the end of `<body>`: after every other stylesheet, so its rules win |
| Development | `<style>` tags the scripts add. A server-rendered page shows without styles until its scripts run                                                                                       |

To paint a page without waiting for its `.css` files: [`InlineStylesheetsPlugin`](./plugins.md#inlinestylesheetsplugin) and [Critical CSS](./critical-css.md).

## PostCSS

Add `config/postcss.config.mjs` (or `.cjs`, or `.js`). It is used for every stylesheet, after Sass:

```bash
npm install -D autoprefixer
```

```js
// config/postcss.config.mjs
import autoprefixer from 'autoprefixer';

export default { plugins: [autoprefixer] };
```

- Without the file, no PostCSS plugin runs. Autoprefixer is not included.
- It has to be in `config/`. A `postcss.config.*` in the project's root is not read.
- Import the plugins, as above. A plugin given by its name (`{ autoprefixer: {} }`) is looked for from this package, and with pnpm it is not found.
- Autoprefixer takes the browsers from the project's [`.browserslistrc`](./browsers.md).

[Tailwind](./recipes.md#tailwind) works the same way.

## Images

An imported image is written to `assets/images/` with a hash in its name. It is never put inside the code, however small: [how to change that](./recipes.md#replace-a-rule-of-the-preset).

In CSS, write the path from the stylesheet:

```scss
// src/hero.module.scss
.hero {
  background: url('./hero.jpg');
}
```

In a file that another one loads with `@use`, write the path from the file your code imports: `url()` is resolved there.

## SVG

| File name      | Import                                 | For                                           |
| -------------- | -------------------------------------- | --------------------------------------------- |
| `*.svg`        | `import logoUrl from './logo.svg'`     | `<img src={logoUrl}>`                         |
| `*.source.svg` | `import icon from './icon.source.svg'` | markup in the page, so that CSS can colour it |

```tsx
// src/icon.tsx
import icon from './icon.source.svg';

export const Icon = () => (
  <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon }} />
);
```

Do this only with SVG files of your own: the markup can hold scripts.

## Fonts

`.woff`, `.woff2`, `.eot`, `.ttf` and `.otf` files used in a stylesheet are written to `assets/fonts/`:

```css
/* src/styles/global.css */
@font-face {
  font-family: 'Inter';
  src: url('./inter.woff2') format('woff2');
  font-display: swap;
}
```

Use fonts from CSS only. An `import` of a font in code has no type, and gives `undefined` on the server. A font you need the URL of, for a `<link rel="preload">`, goes into `public/`.

When the files are on another domain (a CDN), that domain has to send `Access-Control-Allow-Origin`: browsers ask for it for fonts.

## The public folder

Everything in `public/` is copied into the build with the same names: into `dist` in CSR mode, `dist/public` in SSR mode. The dev servers have it too. Use it for files whose name must not change: `favicon.ico`, `robots.txt`.

`public/favicon.ico` is at `/favicon.ico`, or under your `output.publicPath`:

```html
<link rel="icon" href="/favicon.ico" />
```

These files are not minified and have no hash. Everyone can download them. The folder is optional.

A stylesheet can't use such an address: `url('/photo.png')` is looked for as a file and stops the build. Keep images for CSS in `src`.

## Other kinds of files

A type that is not in the tables needs a rule. Put it in the first argument, for both builds: then the server knows the same URL.

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig({
  module: {
    rules: [
      {
        test: /\.(mp4|webm)$/u,
        type: 'asset/resource',
        generator: { filename: 'assets/videos/[name].[contenthash:8][ext]' },
      },
    ],
  },
});
```

```ts
// src/@types/files.d.ts
declare module '*.mp4' {
  const src: string;
  export default src;
}
```

`type: 'asset/source'` gives the text of the file instead of its URL.

## Common mistakes

| You see                                                                          | Why                                                  | What to do                                                       |
| -------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------- |
| `Cannot read properties of undefined` at `styles.card`                           | A default import of a CSS Module                     | `import * as styles`                                             |
| `Cannot find module './card.module.scss' or its corresponding type declarations` | The types are missing                                | Import `@mainset/bundler-webpack/global-types` in a `.d.ts` file |
| `Loading PostCSS "…" plugin failed: Cannot find module`                          | The plugin is given by its name                      | Import it and pass the function                                  |
| `Can't resolve '/photo.png'` from a stylesheet                                   | A `public/` address in CSS                           | Move the image to `src` and use a relative path                  |
| `Can't resolve './photo.png'` from a file loaded with `@use`                     | The path is resolved from the file your code imports | Write it from there                                              |
| A class in `*.module.scss` has no effect                                         | The markup has the plain name, `className="card"`    | `className={styles.card}`                                        |
