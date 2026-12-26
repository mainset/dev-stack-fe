# Prettier

Shared Prettier config: single quotes, commas after the last item, sorted imports.

```js
// prettier.config.mjs
export { default } from '@mainset/dev-stack-fe/prettier';
```

```bash
npx prettier --write .   # format everything
npx prettier --check .   # fail if something is not formatted, for CI
```

The [ESLint config](./eslint.md) reads this file too and reports the same differences in code. Files that ESLint doesn't read (SCSS, JSON, Markdown, YAML) are formatted by Prettier alone, for example [before each commit](./commits.md).

The config has two exports, both the same object: `mainsetPrettierConfig` and the default one.

## What it sets

| Option                      | Value                                   | Meaning                                                     |
| --------------------------- | --------------------------------------- | ----------------------------------------------------------- |
| `singleQuote`               | `true`                                  | `'text'`, not `"text"`. JSX attributes keep double quotes   |
| `trailingComma`             | `'all'`                                 | A comma after the last item of a list on several lines      |
| `plugins`                   | `@trivago/prettier-plugin-sort-imports` | Sorts the imports. It comes with this package               |
| `importOrder`               | `['^[./]']`                             | Packages first, then the files of the project (`./`, `../`) |
| `importOrderSeparation`     | `true`                                  | An empty line between the two groups                        |
| `importOrderSortSpecifiers` | `true`                                  | Sorts the names in `{ }` too                                |

All other options have Prettier's defaults: 80 characters in a line, two spaces, semicolons.

```ts
import express from 'express';
import fs from 'node:fs';
import { useEffect, useState } from 'react';

import { helper } from '../utils';
import styles from './page.module.scss';
```

## Change an option

```js
// prettier.config.mjs
import { mainsetPrettierConfig } from '@mainset/dev-stack-fe/prettier';

/** @type {import('prettier').Config} */
export default {
  ...mainsetPrettierConfig,
  printWidth: 100,
  overrides: [{ files: '*.md', options: { proseWrap: 'always' } }],
};
```

## Recipes

### More groups of imports

`importOrder` is a list of regular expressions, one per group. `<BUILTIN_MODULES>` stands for Node's own modules, `<THIRD_PARTY_MODULES>` for the packages that no other line matches. This one also separates a path alias, `@/`:

```js
// prettier.config.mjs
import { mainsetPrettierConfig } from '@mainset/dev-stack-fe/prettier';

/** @type {import('prettier').Config} */
export default {
  ...mainsetPrettierConfig,
  importOrder: [
    '<BUILTIN_MODULES>',
    '<THIRD_PARTY_MODULES>',
    '^@/',
    ...mainsetPrettierConfig.importOrder,
  ],
};
```

### Imports that must stay in their order

Imports without names (`import './polyfills'`, `import './global.scss'`) are sorted like the others. When their order matters, you have two ways:

- In one file: start it with `// sort-imports-ignore`. Its imports are not sorted at all.
- Everywhere: set `importOrderSideEffects: false`. These imports stay where they are, and the others are sorted between them.

### Format in the editor

In VS Code, install the Prettier extension (`esbenp.prettier-vscode`) and add:

```json
{
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.formatOnSave": true
}
```

to `.vscode/settings.json`. The extension uses the `prettier` and the config of the project.

### Files Prettier skips

Prettier skips `node_modules`, and what `.gitignore` and `.prettierignore` list. `ms-cli init --mode config` writes this `.prettierignore`:

| What                   | Entries                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| Files without a format | `LICENSE`, `.gitignore`, `.keep`, `.prettierignore`, `.dockerignore`, `Dockerfile`, `.husky` |
| Written by a tool      | `pnpm-lock.yaml`                                                                             |
| Not for Prettier       | `*.sh`, `*.toml`, `*.env*`, `.npmrc.example`, `*.ico`, `*.svg`                               |

Add your generated files. The rule `prettier/prettier` of ESLint follows `.prettierignore` too, but not `.gitignore`.

## Common mistakes

| You see                                                    | Why                                         | What to do                                                    |
| ---------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| Imports are not sorted after you added a plugin            | Your `plugins` replaced the shared list     | `plugins: [...mainsetPrettierConfig.plugins, 'your-plugin']`  |
| `[error] No parser could be inferred for file`             | The file is of a type Prettier doesn't know | Add `--ignore-unknown`, or list the file in `.prettierignore` |
| Styles or polyfills load in another order after formatting | Imports without names were sorted           | See [the recipe](#imports-that-must-stay-in-their-order)      |
