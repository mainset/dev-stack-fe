# `ms-cli node-sourcer`

Builds a package for npm with Rslib: ES modules, CommonJS and type declarations.

```bash
ms-cli node-sourcer --exec build
ms-cli node-sourcer --exec watch
ms-cli node-sourcer --exec build --target web --bundless
```

It needs [`@mainset/builder-rslib`](../../builder-rslib/README.md) and `@mainset/dev-stack-fe`.

| Option                | Type                     | Default                                        | Meaning                                                    |
| --------------------- | ------------------------ | ---------------------------------------------- | ---------------------------------------------------------- |
| `-e, --exec <type>`   | `build` or `watch`       | required                                       | Build once, or again on every change                       |
| `-t, --target <name>` | `node`, `web` or `react` | `node`                                         | What the package is for. Chooses the preset                |
| `--bundless`          | flag                     | off                                            | Compile each source file on its own, instead of one bundle |
| `-c, --config <path>` | path                     | `./rslib.config.mts`, or the preset without it | The Rslib config. A path you give must exist               |

| `--target` | For                                     |
| ---------- | --------------------------------------- |
| `node`     | Code that runs on Node, or anywhere     |
| `web`      | Code for the browser, with CSS and SCSS |
| `react`    | The same, with React components         |

A project with its own config ignores `--target`: the config says which preset it extends.

## What it writes

| Folder       | What is in it                                                         |
| ------------ | --------------------------------------------------------------------- |
| `dist/esm`   | ES modules, `.mjs`                                                    |
| `dist/cjs`   | CommonJS, `.cjs`                                                      |
| `dist/types` | Type declarations, made by TypeScript from `tsconfig.build-type.json` |

A bundle starts from `src/index.mts`, `index.ts` or `index.tsx`. With `--bundless`, every file of `src` is compiled, except `__tests__` folders.

`build` empties `dist` first. `watch` keeps it, so whatever uses the package meanwhile always finds its files.

## Recipes

### A package

```json
{
  "name": "my-package",
  "version": "1.0.0",
  "type": "module",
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
    "dev": "cross-env NODE_ENV=development ms-cli node-sourcer --exec watch"
  }
}
```

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "include": ["src"]
}
```

The first file is `package.json`, the second `tsconfig.build-type.json`. The second is required. It leaves the tests out of the declarations. If you give it an `exclude` of your own, add the tests to it: `"src/**/__tests__"`.

### Change the build

```ts
// rslib.config.mts
import { generateNodeSourcerRslibConfig } from '@mainset/builder-rslib';

export default generateNodeSourcerRslibConfig({
  output: { minify: true },
});
```

What each preset does and everything you can change: [Presets](../../builder-rslib/docs/presets.md).

## Common mistakes

| You see                                                           | Why                                                                              | What to do                              |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------- |
| `The specified path does not exist: '…/tsconfig.build-type.json'` | The declarations need that file                                                  | Add it, as above                        |
| `"@mainset/builder-rslib" is not installed`                       | It doesn't come with the CLI                                                     | `npm install -D @mainset/builder-rslib` |
| Test declarations in `dist/types`                                 | The config has an `exclude` without the tests                                    | Add `"src/**/__tests__"` to it          |
| `Allowed choices are node, web, react.`                           | A wrong `--target`                                                               | Use one of the three                    |
| `File '…/scripts/….mts' is not under 'rootDir'` (TS6059)          | `tsconfig.build-type.json` has no `include`, so it takes files outside `src` too | Add `"include": ["src"]`                |
