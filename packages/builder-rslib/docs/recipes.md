# Package recipes

Whole small packages to copy, one for each common kind of library.

Create the files of a recipe in an empty folder, then install the tools:

```bash
npm install --save-dev @mainset/builder-rslib @mainset/cli @mainset/dev-stack-fe
```

`npm run build` builds the package, and `npm run dev` builds it again on every change. The recipes share three rules:

- `"type": "module"` in `package.json`, and relative imports that end in `.js` (`./button.js` for `button.ts` and `button.tsx`).
- Types come from `tsconfig.build-type.json`. It extends `tsconfig.json`, so the editor and the build check the code the same way.
- `files` sends `dist` to npm, and npm adds `package.json`, the README and the licence.

A package with nothing but TypeScript, no styles, images or bundled dependencies, doesn't need this builder: [`ms-cli source-code`](../../cli/docs/source-code.md) compiles it with TypeScript alone. [`@mainset/toolkit-js`](https://github.com/mainset/dev-stack-fe/tree/main/packages/toolkit-js) is built that way.

## A Node library

One bundle as an ES module and one as CommonJS.

```bash
npm install --save-dev @types/node
```

`package.json`:

```json
{
  "name": "@acme/read-config",
  "version": "1.0.0",
  "type": "module",
  "sideEffects": false,
  "files": ["dist"],
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "import": "./dist/esm/index.mjs",
      "require": "./dist/cjs/index.cjs"
    }
  },
  "scripts": {
    "build": "ms-cli node-sourcer --exec build",
    "dev": "ms-cli node-sourcer --exec watch"
  }
}
```

`tsconfig.json`:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "compilerOptions": {
    "types": ["node"]
  },
  "include": ["src"]
}
```

`tsconfig.build-type.json`:

```json
{
  "extends": "./tsconfig.json"
}
```

```ts
// src/index.ts
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export interface Config {
  port: number;
}

export async function readConfig(folderPath: string): Promise<Config> {
  const text = await readFile(path.join(folderPath, 'acme.json'), 'utf8');

  return JSON.parse(text) as Config;
}
```

`import { readConfig } from '@acme/read-config'` and `const { readConfig } = require('@acme/read-config')` both work.

## A library with SCSS

A bundle for browsers with one stylesheet. Nothing in the JavaScript imports the stylesheet, so the package gives it an address of its own.

`package.json`:

```json
{
  "name": "@acme/badge",
  "version": "1.0.0",
  "type": "module",
  "sideEffects": ["**/*.css"],
  "files": ["dist"],
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "import": "./dist/esm/index.mjs",
      "require": "./dist/cjs/index.cjs"
    },
    "./styles.css": "./dist/esm/css/main.css"
  },
  "scripts": {
    "build": "ms-cli node-sourcer --exec build --target web",
    "dev": "ms-cli node-sourcer --exec watch --target web"
  }
}
```

`tsconfig.json`:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "compilerOptions": {
    "types": ["@mainset/builder-rslib/global-types"]
  },
  "include": ["src"]
}
```

`tsconfig.build-type.json`:

```json
{
  "extends": "./tsconfig.json"
}
```

```txt
# .browserslistrc
chrome >= 100
firefox >= 100
safari >= 15.4
```

```scss
// src/badge.module.scss
$accent: #0a7;

.badge {
  color: $accent;

  &--new {
    font-weight: bold;
  }
}
```

```ts
// src/index.ts
import * as styles from './badge.module.scss';

export function createBadge(text: string): HTMLSpanElement {
  const badge = document.createElement('span');

  badge.className = `${styles.badge} ${styles['badge--new']}`;
  badge.textContent = text;

  return badge;
}
```

The app imports both:

```ts
// src/main.ts of the app
import { createBadge } from '@acme/badge';
import '@acme/badge/styles.css';

document.body.append(createBadge('New'));
```

> [!IMPORTANT]
> Import CSS Modules with `import * as styles`. See [Styles](./types-and-assets.md#css-modules).

## A React library with one import per component

`--bundless` compiles each file on its own. An app that imports one component gets that component and its styles, and never imports a stylesheet itself.

```bash
npm install --save-dev react @types/react
```

`package.json`:

```json
{
  "name": "@acme/ui",
  "version": "1.0.0",
  "type": "module",
  "sideEffects": ["**/*.css"],
  "files": ["dist"],
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "import": "./dist/esm/index.mjs",
      "require": "./dist/cjs/index.cjs"
    },
    "./*": {
      "types": "./dist/types/*/index.d.ts",
      "import": "./dist/esm/*/index.mjs",
      "require": "./dist/cjs/*/index.cjs"
    }
  },
  "scripts": {
    "build": "ms-cli node-sourcer --exec build --target react --bundless",
    "dev": "ms-cli node-sourcer --exec watch --target react --bundless"
  },
  "peerDependencies": {
    "react": ">=19"
  }
}
```

`tsconfig.json`:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "compilerOptions": {
    "types": ["@mainset/builder-rslib/global-types"]
  },
  "include": ["src"]
}
```

`tsconfig.build-type.json`:

```json
{
  "extends": "./tsconfig.json"
}
```

```scss
// src/button/button.module.scss
.button {
  padding: 8px 16px;
}

.is-loading {
  opacity: 0.5;
}
```

```tsx
// src/button/button.tsx
import type { ComponentProps } from 'react';

import * as styles from './button.module.scss';

export interface ButtonProps extends ComponentProps<'button'> {
  isLoading?: boolean;
}

export function Button({ isLoading = false, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={[styles.button, isLoading && styles.isLoading]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
```

```ts
// src/button/index.ts
export { Button } from './button.js';
export type { ButtonProps } from './button.js';
```

```tsx
// src/card/index.tsx
import type { ReactNode } from 'react';

export function Card({ children }: { children: ReactNode }) {
  return <section>{children}</section>;
}
```

```ts
// src/index.ts
export * from './button/index.js';
export * from './card/index.js';
```

The app imports what it needs:

```tsx
// src/app.tsx of the app
import { Button } from '@acme/ui/button';

export const App = () => <Button isLoading>Save</Button>;
```

> [!IMPORTANT]
> Keep `src/index.ts`. The folders in `dist/esm` start at the deepest folder that holds every source file: see [Output files](./presets.md#one-file-for-each-source-file).

## ES modules only

Half the files. It suits apps with a bundler, and Node 20.19, 22.12 and later, where `require()` can load an ES module.

`package.json`:

```json
{
  "name": "@acme/slug",
  "version": "1.0.0",
  "type": "module",
  "sideEffects": false,
  "files": ["dist"],
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "default": "./dist/esm/index.mjs"
    }
  },
  "scripts": {
    "build": "ms-cli node-sourcer --exec build",
    "dev": "ms-cli node-sourcer --exec watch"
  }
}
```

`tsconfig.json`:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "include": ["src"]
}
```

`tsconfig.build-type.json`:

```json
{
  "extends": "./tsconfig.json"
}
```

```ts
// rslib.config.mts
import { generateNodeSourcerRslibConfig } from '@mainset/builder-rslib';

export default generateNodeSourcerRslibConfig({}, { formats: ['esm'] });
```

```ts
// src/index.ts
export const toSlug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
```

## Leave files out

With `--bundless` every file in `src` is compiled, apart from `__tests__` folders. `exclude` leaves out more: tests next to the code, stories, HTML. TypeScript has a list of its own, in `tsconfig.build-type.json`.

`package.json`:

```json
{
  "name": "@acme/format",
  "version": "1.0.0",
  "type": "module",
  "sideEffects": false,
  "files": ["dist"],
  "exports": {
    "./*": {
      "types": "./dist/types/*.d.ts",
      "import": "./dist/esm/*.mjs",
      "require": "./dist/cjs/*.cjs"
    }
  },
  "scripts": {
    "build": "ms-cli node-sourcer --exec build --bundless",
    "dev": "ms-cli node-sourcer --exec watch --bundless"
  }
}
```

`tsconfig.json`:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "include": ["src"]
}
```

`tsconfig.build-type.json`:

```json
{
  "extends": "./tsconfig.json",
  "exclude": ["src/**/__tests__", "src/**/*.test.ts", "src/**/*.stories.ts"]
}
```

```ts
// rslib.config.mts
import { generateNodeSourcerRslibConfig } from '@mainset/builder-rslib';

export default generateNodeSourcerRslibConfig(
  {},
  { exclude: ['**/*.test.ts', '**/*.stories.ts', '**/*.{html,md}'] },
);
```

```ts
// src/price.ts
export const formatPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;
```

```ts
// src/price.stories.ts
import { formatPrice } from './price.js';

export const small = () => formatPrice(99);
```

```html
<!-- src/preview.html -->
<p>Not for npm</p>
```

`dist/esm` holds `price.mjs` alone, and `import { formatPrice } from '@acme/format/price'` loads it.

## Copy files

Fonts with their licence: files that no code imports, copied as they are.

`package.json`:

```json
{
  "name": "@acme/brand",
  "version": "1.0.0",
  "type": "module",
  "sideEffects": false,
  "files": ["dist"],
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "default": "./dist/esm/index.mjs"
    },
    "./fonts/*": "./dist/esm/fonts/*"
  },
  "scripts": {
    "build": "ms-cli node-sourcer --exec build",
    "dev": "ms-cli node-sourcer --exec watch"
  }
}
```

`tsconfig.json`:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "include": ["src"]
}
```

`tsconfig.build-type.json`:

```json
{
  "extends": "./tsconfig.json"
}
```

```ts
// rslib.config.mts
import { generateNodeSourcerRslibConfig } from '@mainset/builder-rslib';

export default generateNodeSourcerRslibConfig(
  {
    output: {
      copy: [{ from: './assets/fonts', to: 'fonts' }],
    },
  },
  { formats: ['esm'] },
);
```

```ts
// src/index.ts
export const fontFamily = 'Acme Sans, sans-serif';
```

Put `acme-sans.woff2` and `OFL.txt` in `assets/fonts`. They arrive in `dist/esm/fonts`, and an app reaches them as `@acme/brand/fonts/acme-sans.woff2`.

- `from` starts at the package's folder, `to` at the folder of the format. With both formats the files are copied twice, to `dist/esm` and `dist/cjs`.
- Keep the folder outside `src`: with `--bundless`, files in `src` are compiled too. For a folder inside `src`, add it to `exclude`.
- A font that a stylesheet names in `url()` is copied for you.

## Several entries

A library with a command: `import` gives the function, `npx` runs the program.

```bash
npm install --save-dev @types/node
```

`package.json`:

```json
{
  "name": "@acme/shout",
  "version": "1.0.0",
  "type": "module",
  "files": ["dist"],
  "bin": {
    "acme-shout": "./dist/esm/cli.mjs"
  },
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "import": "./dist/esm/index.mjs",
      "require": "./dist/cjs/index.cjs"
    }
  },
  "scripts": {
    "build": "ms-cli node-sourcer --exec build",
    "dev": "ms-cli node-sourcer --exec watch"
  }
}
```

`tsconfig.json`:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "compilerOptions": {
    "types": ["node"]
  },
  "include": ["src"]
}
```

`tsconfig.build-type.json`:

```json
{
  "extends": "./tsconfig.json"
}
```

```ts
// rslib.config.mts
import { generateNodeSourcerRslibConfig } from '@mainset/builder-rslib';

export default generateNodeSourcerRslibConfig({
  source: {
    entry: { cli: './src/cli.ts' },
  },
});
```

```ts
// src/index.ts
export const shout = (text: string) => `${text.toUpperCase()}!`;
```

`src/cli.ts`, with the `#!` on its first line:

```ts
#!/usr/bin/env node
import { shout } from './index.js';

console.log(shout(process.argv.slice(2).join(' ')));
```

`index` stays: it is the preset's entry, and `cli` is added to it. `cli.mjs` imports `index.mjs`, so no code is there twice. The `#!` line is kept, and the file is executable.

Entries are for bundles. With `--bundless` every file is built already, and `exports` in `package.json` is all you need.

With `--target web` or `react`, each entry that has styles gets its own stylesheet: `dist/esm/css/main.css` for `index`, `dist/esm/css/<entry>.css` for the others.

`src/index.ts` must exist: `index` is always built, unless you give an `index` of your own.

## Develop it next to an app in a monorepo

The app uses the built `dist` of the package, and rebuilds when it changes. This one is for pnpm.

```txt
package.json
pnpm-workspace.yaml
apps/web/        the app
packages/ui/     the React library from above
```

```yaml
# pnpm-workspace.yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

`package.json`:

```json
{
  "private": true,
  "scripts": {
    "build": "pnpm --recursive run build",
    "dev": "pnpm --recursive --parallel run dev"
  }
}
```

`apps/web/package.json`:

```json
{
  "name": "web",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "ms-cli web-app --exec build --serveMode csr",
    "dev": "cross-env NODE_ENV=development ms-cli web-app --exec serve --serveMode csr"
  },
  "dependencies": {
    "@acme/ui": "workspace:^",
    "react": "^19.3.1",
    "react-dom": "^19.3.1"
  }
}
```

```bash
pnpm --filter @acme/ui add --save-dev @mainset/builder-rslib @mainset/cli @mainset/dev-stack-fe react @types/react
pnpm --filter web add --save-dev @mainset/bundler-webpack @mainset/cli @mainset/dev-stack-fe @types/react @types/react-dom cross-env

pnpm run build   # once: the app needs a dist to start from
pnpm run dev     # the watch of the package, and the app's dev server
```

- `pnpm --recursive run build` builds a package before what depends on it.
- `watch` never empties `dist`, so the app doesn't lose the package while it rebuilds.
- Use the same `react` version in the package and the app. Two versions are two copies of React in the page, and hooks fail with "Invalid hook call".
- The source of the app is not here: [`@mainset/bundler-webpack`](../../bundler-webpack/README.md) shows it.
