# ESLint

Shared ESLint rules for TypeScript, JavaScript and React code that runs in a browser, on Node or in both.

```js
// eslint.config.mjs
export { default } from '@mainset/dev-stack-fe/eslint';
```

The rules include Prettier's, so the project also needs a [`prettier.config.mjs`](./prettier.md). To run ESLint: [`ms-cli lint`](../../cli/docs/lint.md), or `npx eslint .`.

With rules of your own, after the shared ones:

```js
// eslint.config.mjs
import {
  defineConfig,
  eslintMainsetConfig,
} from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  ...eslintMainsetConfig,
  {
    rules: {
      'no-await-in-loop': 'off',
    },
  },
]);
```

## Exports

| Export                          | What it is                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `eslintMainsetConfig`, default  | The config for React code in a browser. The same as `createEslintConfig()`         |
| `createEslintConfig(options)`   | Makes the config for other code: see [the options](#createeslintconfig)            |
| `defineConfig`, `globalIgnores` | ESLint's own helpers from `eslint/config`, so that a config needs one import       |
| `eslint…Fragment`               | The parts the config is made of: see [the fragments](#what-the-rules-are-based-on) |

### createEslintConfig

| Option  | Type                                 | Default     | Meaning                                       |
| ------- | ------------------------------------ | ----------- | --------------------------------------------- |
| `env`   | `'browser' \| 'node' \| 'universal'` | `'browser'` | Where the code runs: which global names exist |
| `react` | `boolean`                            | `true`      | Whether the rules of React are on             |

| `env`       | Globals                                                | `prefer-object-has-own` |
| ----------- | ------------------------------------------------------ | ----------------------- |
| `browser`   | `window`, `document` and the rest of a browser         | off                     |
| `node`      | `process`, `require`, `__dirname` and the rest of Node | on                      |
| `universal` | Both                                                   | off                     |

- `env` matters for JavaScript files. In TypeScript files the compiler checks global names, by [`lib` and `types`](./typescript.md#what-each-preset-sets), so ESLint's `no-undef` is off there.
- `browser` does not report `process` or `Buffer`: the XO rules know the globals Node has in ES modules.

## What the rules are based on

In this order. A later part wins over an earlier one.

| #   | Fragment                                      | What it holds                                                                                                                      |
| --- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `eslintCommonFragment`                        | `js/recommended`: ESLint's own recommended rules                                                                                   |
| 2   | `eslintXoFragment`                            | [`eslint-config-xo`](https://github.com/xojs/eslint-config-xo): many stricter rules for JavaScript, and a check of `*.json5` files |
| 3   | `eslintBrowserFragment`, `eslintNodeFragment` | The global names of the browser, of Node                                                                                           |
| 4   | `eslintTypeScriptFragment`                    | The `recommended` rules of `typescript-eslint`. None of them needs type information                                                |
| 5   | `eslintCommonJSFragment`                      | Reads `*.cjs` files as CommonJS and allows `require()` there                                                                       |
| 6   | `eslintReactFragment`                         | The `recommended` rules of `eslint-plugin-react`, for the version of React that is installed                                       |
| 7   | `eslintTestsFragment`                         | [No imports of the product's code](#end-to-end-tests-that-import-the-code) in `e2e` folders                                        |
| 8   | `eslintPrettierFragment`                      | Turns off the rules about formatting, and reports what Prettier would change as `prettier/prettier`                                |
| 9   | `eslintIgnoresFragment`                       | The files ESLint skips                                                                                                             |

They cover `js`, `mjs`, `cjs`, `ts`, `mts`, `cts`, `jsx` and `tsx` files. Skipped folders: `node_modules`, `dist`, `coverage`, `playwright-report`, `test-results`, `@mf-types`.

### What is changed, and why

| Rule                                    | Here                          | Why                                                                                                    |
| --------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| `require-unicode-regexp`                | The flag `u` or `v`           | XO asks for `v`. TypeScript accepts it only with a `target` of ES2024 or later                         |
| `capitalized-comments`                  | off                           | A comment may start with a small letter                                                                |
| `@stylistic/curly-newline`              | off                           | XO wants a line break in every brace, Prettier prints an empty block as `{}`: no code passes both      |
| `prefer-object-has-own`                 | off, except for `env: 'node'` | `Object.hasOwn` is ES2022. The [preset for web apps](./typescript.md#what-each-preset-sets) has ES2021 |
| `@typescript-eslint/no-require-imports` | off in `*.cjs`                | CommonJS has no other way to import                                                                    |
| `react/react-in-jsx-scope`              | off                           | JSX compiles without `import React`, with the [tsconfig presets](./typescript.md) and both builders    |

### Rules you meet first

| Rule                                         | What it wants                                                                     |
| -------------------------------------------- | --------------------------------------------------------------------------------- |
| `@stylistic/padding-line-between-statements` | An empty line after a block of several lines                                      |
| `camelcase`                                  | No `first_name` as a name or a key: see [the recipe](#snake_case-in-api-payloads) |
| `func-names`                                 | No name for a function expression                                                 |
| `no-await-in-loop`                           | `Promise.all`, or the rule off where the order matters                            |
| `no-implicit-coercion`                       | `Boolean(value)`, not `!!value`                                                   |
| `no-negated-condition`                       | No `!` or `!==` in an `if` with an `else`, nor in `a ? b : c`                     |
| `no-restricted-globals`                      | No `event`, `atob`, `btoa`                                                        |
| `react/prop-types`                           | Types for the props of every component                                            |
| `no-warning-comments`                        | A warning for a comment that starts with `TODO`, `FIXME` or `XXX`                 |
| `max-params`, `max-depth`, `complexity`      | A warning above 4 parameters, 4 nested blocks, a complexity of 20                 |

Warnings don't fail the run. A comment that turns a rule off without need is an error.

## Recipes

### Node code

```js
// eslint.config.mjs
import { createEslintConfig } from '@mainset/dev-stack-fe/eslint';

export default createEslintConfig({ env: 'node', react: false });
```

For a package that runs in both places use `env: 'universal'`. For browser code without React use `createEslintConfig({ react: false })`.

### A monorepo with web apps and services

Give each folder its own config, with `files` and `extends`:

```js
// eslint.config.mjs
import { createEslintConfig, defineConfig } from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  {
    files: ['apps/**'],
    extends: [createEslintConfig({ env: 'browser' })],
  },
  {
    // The services, and the config files in the root
    files: ['services/**', '*.{js,mjs,cjs,ts,mts}'],
    extends: [createEslintConfig({ env: 'node', react: false })],
  },
]);
```

A file outside every group gets no rules, so name all the folders with code.

### snake_case in API payloads

`properties: 'never'` leaves the keys of objects alone, so `{ first_name: firstName }` passes:

```js
// eslint.config.mjs
import {
  defineConfig,
  eslintMainsetConfig,
} from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  ...eslintMainsetConfig,
  {
    rules: {
      camelcase: ['error', { properties: 'never' }],
    },
  },
]);
```

Variables are still checked. Rename while you destructure: `const { first_name: firstName } = user`.

### Turn rules off for tests

```js
// eslint.config.mjs
import {
  defineConfig,
  eslintMainsetConfig,
} from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  ...eslintMainsetConfig,
  {
    files: ['**/__tests__/**', '**/*.test.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'no-await-in-loop': 'off',
    },
  },
]);
```

### End-to-end tests that import the code

In `js`, `mjs`, `ts`, `mts` and `tsx` files of an `e2e` folder, an import from a path with `src/` or `dist/` is an error. An end-to-end test checks a running product by its address, whichever code it runs, so its folder can move to a repository of its own.

Move the test to `__tests__`, or the helper to the `e2e` folder. To allow such imports:

```js
// eslint.config.mjs
import {
  defineConfig,
  eslintMainsetConfig,
} from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  ...eslintMainsetConfig,
  {
    files: ['**/e2e/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
]);
```

### Skip more files

```js
// eslint.config.mjs
import {
  defineConfig,
  eslintMainsetConfig,
  globalIgnores,
} from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  ...eslintMainsetConfig,
  globalIgnores(['**/generated/**', 'public/**']),
]);
```

### Only some of the fragments

`createEslintConfig` covers most cases. To leave a part out, list the others in the order of [the table](#what-the-rules-are-based-on). This one has no XO rules:

```js
// eslint.config.mjs
import {
  defineConfig,
  eslintBrowserFragment,
  eslintCommonFragment,
  eslintCommonJSFragment,
  eslintIgnoresFragment,
  eslintPrettierFragment,
  eslintReactFragment,
  eslintTestsFragment,
  eslintTypeScriptFragment,
} from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  ...eslintCommonFragment,
  ...eslintBrowserFragment,
  ...eslintTypeScriptFragment,
  // after TypeScript: it turns one of its rules off
  ...eslintCommonJSFragment,
  ...eslintReactFragment,
  ...eslintTestsFragment,
  // after everything that has rules about formatting
  ...eslintPrettierFragment,
  ...eslintIgnoresFragment,
]);
```

## Common mistakes

| You see                                                                        | Why                                                                  | What to do                             |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------- | -------------------------------------- |
| `prettier/prettier` asks for double quotes everywhere                          | There is no `prettier.config.mjs`, so Prettier's defaults apply      | Add [the config](./prettier.md)        |
| `React version was set to "detect" … but the "react" package is not installed` | The rules of React are on in a project without React                 | `createEslintConfig({ react: false })` |
| `unknown env "…", expected one of: browser, node, universal`                   | A wrong `env`                                                        | Use one of the three                   |
| Your rule has no effect                                                        | It stands before `...eslintMainsetConfig`                            | Put your objects after it              |
| An option of a rule is lost                                                    | A rule with options replaces the shared options, they are not merged | Repeat the options you want to keep    |
