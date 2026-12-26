# TypeScript

Strict tsconfig presets for web apps, libraries and Node services, and the TypeScript version that reads them.

```json
// tsconfig.json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--esm"
}
```

Check the types with `npx @mainset/cli source-code --exec check`. More about this command: [`ms-cli source-code`](../../cli/docs/source-code.md).

## Which preset to extend

| You make                                                                            | Extend                                                                               |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [A web app](#web-app), built by webpack or another bundler                          | `@mainset/dev-stack-fe/tsconfig--bundler` and `@mainset/dev-stack-fe/tschunk--react` |
| [A library](#library) in TypeScript only, compiled by `ms-cli source-code`          | `@mainset/dev-stack-fe/tsconfig--esm`                                                |
| [A Node service](#node-service)                                                     | `@mainset/dev-stack-fe/tsconfig--esm`, with the types of Node                        |
| [A library that Rslib builds](#library-built-with-rslib), with styles or components | `@mainset/dev-stack-fe/tsconfig--type-only`                                          |
| [A monorepo](#monorepo)                                                             | In every package, the preset for its kind                                            |
| A preset of your own                                                                | `@mainset/dev-stack-fe/tsconfig--base`                                               |

`tschunk--react` is a part to add to a preset, not a preset. It sets nothing at the moment, because JSX is on in every preset. List it in projects with React, so that settings for React reach them.

## What each preset sets

`tsconfig--base` is in all of them:

| Option                                       | Value       | What it means for your code                                                                                   |
| -------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------- |
| `strict`                                     | `true`      | All the strict checks                                                                                         |
| `noUncheckedIndexedAccess`                   | `true`      | `list[0]` may be `undefined`: check it first                                                                  |
| `exactOptionalPropertyTypes`                 | `true`      | `{ size?: number }` can't get `{ size: undefined }`: leave the key out, or write `size?: number \| undefined` |
| `verbatimModuleSyntax`                       | `true`      | Types are imported with `import type`. Tools that compile one file at a time need it                          |
| `isolatedModules`                            | `true`      | An error for code that such tools can't compile                                                               |
| `noUncheckedSideEffectImports`               | `true`      | `import './style.scss'` needs a [declaration](#web-app), so a wrong path is found                             |
| `module`                                     | `nodenext`  | Modules as Node reads them                                                                                    |
| `moduleDetection`                            | `force`     | Every file is a module, also one without imports                                                              |
| `target`                                     | `esnext`    | The syntax stays as you wrote it. Set an older one if your users' Node or browsers need it                    |
| `types`                                      | `[]`        | No global types, until you name them: `["node"]`                                                              |
| `jsx`                                        | `react-jsx` | JSX without `import React`. It needs `@types/react`                                                           |
| `declaration`, `declarationMap`, `sourceMap` | `true`      | `.d.ts` files, and maps to the sources                                                                        |
| `skipLibCheck`                               | `true`      | The `.d.ts` files of packages are not checked                                                                 |

The others add to it:

| Option                | `tsconfig--esm`                                       | `tsconfig--type-only` | `tsconfig--bundler`             |
| --------------------- | ----------------------------------------------------- | --------------------- | ------------------------------- |
| `module`              | `nodenext`                                            | `nodenext`            | `esnext`                        |
| `moduleResolution`    | `nodenext`                                            | `nodenext`            | `bundler`                       |
| `lib`                 | not set: the newest JavaScript, and the browser's API | the same              | `ES2021`, `DOM`, `DOM.Iterable` |
| `resolveJsonModule`   | `true`                                                | `true`                | `true`                          |
| `rootDir`             | `src`                                                 | `src`                 | not set                         |
| `outDir`              | `dist/esm`                                            | not used              | not set                         |
| `declarationDir`      | `dist/types`                                          | `dist/types`          | not set                         |
| `emitDeclarationOnly` |                                                       | `true`                |                                 |
| `exclude`             | `dist`, `e2e`, `*.config.*`, `src/**/__tests__`       | the same              | not set                         |

The folders are those of the project that extends the preset. The tests are left out so that they don't get into `dist` and the npm package.

`lib` of the web preset is ES2021, because nothing is polyfilled: it has what the oldest supported browsers have. So `[].at()` and `Object.hasOwn` are errors.

### nodenext or bundler

| `moduleResolution` | For                                                  | A relative import               | `exports` and `imports` of `package.json` |
| ------------------ | ---------------------------------------------------- | ------------------------------- | ----------------------------------------- |
| `nodenext`         | Code that Node runs as it is compiled, and libraries | Has the extension: `./price.js` | Followed                                  |
| `bundler`          | Code that goes through a bundler                     | Works without it: `./price`     | Followed                                  |

The extension is that of the compiled file: `./price.js` for `price.ts`, `./price.mjs` for `price.mts`.

## Which tsc runs

This package brings two versions. `@typescript/native` is TypeScript 7: its `tsc` compiles your code and checks the types, and `ms-cli` runs it. `typescript` is TypeScript 6 under its usual name, because tools such as `typescript-eslint` read code through its JavaScript API, which the `typescript` package no longer has in version 7; its command is `tsc6`.

So run TypeScript through [`ms-cli source-code`](../../cli/docs/source-code.md). You don't have to add `typescript` to your project for it.

## Recipes

### Web app

```bash
npm install -D @types/react @types/react-dom
```

```json
// tsconfig.json
{
  "extends": [
    "@mainset/dev-stack-fe/tsconfig--bundler",
    "@mainset/dev-stack-fe/tschunk--react"
  ],
  "compilerOptions": {
    // The bundler builds the app, TypeScript only checks it
    "noEmit": true
  },
  "include": ["src", "config"]
}
```

The compiler has to know what an import of a style or an image is. With `@mainset/bundler-webpack`:

```ts
// src/@types/bundler-webpack.d.ts
import '@mainset/bundler-webpack/global-types';
```

With another bundler, use its own types, or declare the files:

```ts
// src/@types/assets.d.ts
declare module '*.scss';
declare module '*.svg';
```

If all the browsers you support have ES2022, raise `lib`. Your list replaces the one of the preset:

```json
// tsconfig.json
{
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"]
  }
}
```

### Library

```json
// tsconfig.json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--esm",
  "include": ["src"]
}
```

And `package.json`:

```json
{
  "name": "@acme/shared",
  "version": "1.0.0",
  "type": "module",
  "files": ["dist"],
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "default": "./dist/esm/index.js"
    }
  },
  "scripts": {
    "build": "ms-cli source-code --exec compile",
    "dev": "ms-cli source-code --exec watch"
  }
}
```

`npm run build` compiles `src/index.ts` to `dist/esm/index.js` and `dist/types/index.d.ts`.

### Node service

```bash
npm install -D @types/node
```

```json
// tsconfig.json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--esm",
  "compilerOptions": {
    // No `document` or `window`
    "lib": ["ESNext"],
    // `process`, `node:fs` and the rest of Node
    "types": ["node"]
  },
  "include": ["src"]
}
```

And `package.json`:

```json
{
  "name": "users",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "ms-cli source-code --exec compile",
    "start": "node ./dist/esm/index.js"
  }
}
```

### Library built with Rslib

[`ms-cli node-sourcer`](../../cli/docs/node-sourcer.md) builds the JavaScript with Rslib, and the declarations with this file:

```json
// tsconfig.build-type.json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "include": ["src"]
}
```

### Monorepo

Put what the packages share in the root, and extend it. The folders (`src`, `dist`) are still those of each package:

```json
// tsconfig.node.json, in the root
{
  "extends": "@mainset/dev-stack-fe/tsconfig--esm",
  "compilerOptions": {
    "lib": ["ESNext"],
    "types": ["node"]
  }
}
```

```json
// services/users/tsconfig.json
{
  "extends": "../../tsconfig.node.json",
  "include": ["src"]
}
```

```json
// apps/web/tsconfig.json
{
  "extends": [
    "@mainset/dev-stack-fe/tsconfig--bundler",
    "@mainset/dev-stack-fe/tschunk--react"
  ],
  "compilerOptions": {
    "noEmit": true
  },
  "include": ["src"]
}
```

A package reads the compiled `dist/types` of another one, so build the packages that others import first.

### Check the types of tests too

`tsconfig--esm` leaves the tests out of the build, and so out of the check. A second file checks everything:

```json
// tsconfig.check.json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "rootDir": ".",
    "noEmit": true
  },
  "include": ["."],
  "exclude": ["dist"]
}
```

```bash
npx @mainset/cli source-code --exec check --config ./tsconfig.check.json
```

## Common mistakes

| You see                                                                                           | Why                                                                             | What to do                                                   |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| TS1287: `A top-level 'export' modifier cannot be used on value declarations in a CommonJS module` | `package.json` has no `"type": "module"`, so Node reads `.ts` files as CommonJS | Add it, or name the files `.mts`                             |
| TS2835: `Relative import paths need explicit file extensions`                                     | `nodenext` resolves imports as Node does                                        | `./price.js`. For code a bundler builds: `tsconfig--bundler` |
| TS2591: `Cannot find name 'process'` or `'node:fs'`                                               | `types` is empty                                                                | Install `@types/node` and set `"types": ["node"]`            |
| TS1484: `'Foo' is a type and must be imported using a type-only import`                           | `verbatimModuleSyntax`                                                          | `import type { Foo } from …`                                 |
| TS2882: `Cannot find module or type declarations for side-effect import of './style.scss'`        | `noUncheckedSideEffectImports`                                                  | [Declare the files](#web-app)                                |
| TS2550: `Property 'at' does not exist`                                                            | The web preset has the API of ES2021                                            | Use an older way, or [raise `lib`](#web-app)                 |
| TS7026: `no interface 'JSX.IntrinsicElements' exists`                                             | There are no types of React                                                     | Install `@types/react`                                       |
| TS6059: `… is not under 'rootDir'`                                                                | A `.ts` file outside `src`, for example in `scripts`                            | `"include": ["src"]`                                         |
| TS1543: `Importing a JSON file … requires a 'type: "json"' import attribute`                      | Node asks for it in ES modules                                                  | `import data from './data.json' with { type: 'json' }`       |
| Tests are in `dist`                                                                               | Your `exclude` replaced the list of the preset                                  | Repeat the list, or use only `include`                       |
| `.js` files next to the sources                                                                   | `tsc` ran with the web preset, which has no `outDir`                            | `"noEmit": true`                                             |
