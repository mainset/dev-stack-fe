# Styles, images and types

What an import of a stylesheet or an image gives in your package, how TypeScript learns about it, and how the files reach the app.

`tsconfig.build-type.json`:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "compilerOptions": {
    "types": ["@mainset/builder-rslib/global-types"]
  },
  "include": ["src"]
}
```

```ts
// src/index.ts
import * as styles from './badge.module.scss';
import icon from './star.source.svg';

export const badge = `<span class="${styles.badge}">${icon}</span>`;
```

Styles need `--target web` or `react`. Images work in every [target](./presets.md).

## What is declared

`@mainset/builder-rslib/global-types` has types only, and TypeScript only loads it when you ask. In place of `types`, a file in `src` can load it:

```ts
// src/@types/builder-rslib.d.ts
import '@mainset/builder-rslib/global-types';
```

| Pattern                                          | Import it as                        | What you get                                          |
| ------------------------------------------------ | ----------------------------------- | ----------------------------------------------------- |
| `*.module.css`, `*.module.scss`, `*.module.sass` | `import * as styles from '…'`       | The class names: `styles.button` is `'button-P7aUhS'` |
| `*.css`, `*.scss`, `*.sass`                      | `import './base.scss'`              | Nothing. The styles go into the package's CSS         |
| `*.source.svg`                                   | `import icon from './x.source.svg'` | The text of the SVG, `'<svg …>'`                      |
| `*.svg`, `*.png`                                 | `import logo from './logo.svg'`     | The URL of the file, once [the app is built](#images) |

Other files work when you build, but have no declaration here, so TypeScript reports TS2307:

- `*.avif`, `*.gif`, `*.ico`, `*.jpeg`, `*.jpg` and `*.webp`. `@mainset/bundler-webpack/global-types` declares them, so code that passes in an app can fail in a package.
- Fonts, video and text files.

Declare the ones you use:

```ts
// src/@types/assets.d.ts
declare module '*.webp' {
  const src: string;
  export default src;
}
```

`process.env.NODE_ENV` isn't declared either. Install `@types/node`, and add `"node"` to `types`.

> [!NOTE]
> The declarations need `"skipLibCheck": true`, which every preset of `@mainset/dev-stack-fe` sets. Without it TypeScript reports TS1203 in them.

## CSS Modules

| You write                                   | Types        | A bundle        | With `--bundless`                                        |
| ------------------------------------------- | ------------ | --------------- | -------------------------------------------------------- |
| `import * as styles from './x.module.scss'` | pass         | works           | works                                                    |
| `import styles from './x.module.scss'`      | pass         | the build fails | the build passes, and the app fails: there is no default |
| `import { button } from './x.module.scss'`  | fail, TS2305 | works           | works                                                    |

So always write `import * as styles`.

- Every class name has two forms: `.is-active` is `styles['is-active']` and `styles.isActive`.
- The type of a name is `string | undefined`, and a wrong name is not an error. Write `` `${styles.button}` `` where a `string` is required.
- The name in the page is the class and a hash of the package's name, the file's path and the class. So the styles of two packages never mix.
- `.is-active` in a file without `.module.` keeps its name.

## How styles reach the app

### In a bundle

All styles are in `dist/esm/css/main.css`, and no JavaScript imports it. Give it an address in `package.json`, and the app imports it once:

```json
{
  "sideEffects": ["**/*.css"],
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "import": "./dist/esm/index.mjs",
      "require": "./dist/cjs/index.cjs"
    },
    "./styles.css": "./dist/esm/css/main.css"
  }
}
```

```ts
// src/main.ts of the app
import '@acme/badge/styles.css';
```

### With --bundless

Each JavaScript file imports its own CSS, so the app gets the styles of the components it uses and imports no stylesheet. The app needs a bundler that takes CSS from packages, as [`@mainset/bundler-webpack`](../../bundler-webpack/README.md) does.

> [!IMPORTANT]
> `"sideEffects": false` tells the app's bundler that it may drop these imports, and the app loses all the styles, with no error. Write `"sideEffects": ["**/*.css"]`.

## Images

An image is copied to `dist/esm/static/image`, or `static/svg` for an SVG, and the code keeps an `import` of it. The app's bundler makes the URL.

- Node can't load such an import. For code that runs in Node without a bundler, use `*.source.svg`, or [copy the file](./recipes.md#copy-files) and read it by its path.
- The file keeps its name, without its folder. Two different `icon.png` stop the build: rename one, or [add a hash](./configuration.md#two-images-with-one-name).

`*.source.svg` is part of the code: no file, no request. Put it into the page as HTML, and only when the SVG is your own: an SVG can hold scripts.

```tsx
// src/star.tsx
import star from './star.source.svg';

export const Star = () => <span dangerouslySetInnerHTML={{ __html: star }} />;
```

## Fonts and images in CSS

`url()` in a stylesheet is followed: the file is copied to `static/font` or `static/image`, and the CSS points at the copy.

```scss
// src/fonts.scss
@font-face {
  font-family: 'Acme Sans';
  src: url('./fonts/acme-sans.woff2') format('woff2');
}
```

## Common mistakes

| You see                                                              | Why                                                                          | What to do                                           |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------- |
| `export 'default' (imported as 'styles') was not found`              | CSS Modules have no default export                                           | `import * as styles`                                 |
| `does not provide an export named 'default'`                         | The same, in a package built with `--bundless`                               | `import * as styles`                                 |
| TS2307 or TS2882 for a `.scss` or `.svg` file                        | The declarations are not loaded                                              | Add `@mainset/builder-rslib/global-types` to `types` |
| The component has class names, but no styles                         | The app doesn't import the stylesheet of a bundle, or `"sideEffects": false` | [Import it](#in-a-bundle), or name the CSS files     |
| `Unknown file extension ".css"` or `".svg"`                          | Node runs the package without a bundler                                      | A bundle for styles, `*.source.svg` for images       |
| `Multiple assets produce different content for the same output file` | Two images have one name                                                     | [Images](#images)                                    |
