# @mainset/builder-rslib

Builds an npm package from TypeScript, SCSS and React components, with [Rslib](https://rslib.rs): ES modules, CommonJS and type declarations, with no config to write.

## Install

```bash
npm install --save-dev @mainset/builder-rslib @mainset/cli @mainset/dev-stack-fe
```

`@mainset/cli` has the command that runs the build, `@mainset/dev-stack-fe` has TypeScript and its settings. Both are required.

## Quick start

`package.json`:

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
    "dev": "ms-cli node-sourcer --exec watch"
  }
}
```

`tsconfig.build-type.json`:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "include": ["src"]
}
```

```ts
// src/index.ts
export const greet = (name: string) => `Hello, ${name}!`;
```

```bash
npm run build
```

`dist` now has `esm/index.mjs`, `cjs/index.cjs` and `types/index.d.ts`.

Choose the target by what is in the package:

| In the package                               | Command                                                                             |
| -------------------------------------------- | ----------------------------------------------------------------------------------- |
| TypeScript for Node, or for anywhere         | `ms-cli node-sourcer --exec build`                                                  |
| Code for the browser, CSS, SCSS              | `ms-cli node-sourcer --exec build --target web`                                     |
| React components                             | `ms-cli node-sourcer --exec build --target react`                                   |
| TypeScript only, with nothing else to handle | [`ms-cli source-code`](../cli/docs/source-code.md), which doesn't need this package |

Add `--bundless` to keep one output file for each source file.

## Documentation

| Page                                                   | What is in it                                                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| [Build targets and output files](./docs/presets.md)    | `node`, `web` and `react`: what each one builds, bundles, leaves out and supports |
| [Configuration](./docs/configuration.md)               | `rslib.config.mts`: change a preset, choose the formats, leave files out          |
| [Styles, images and types](./docs/types-and-assets.md) | What an import of SCSS, SVG or PNG gives, and how it reaches the app              |
| [Package recipes](./docs/recipes.md)                   | Whole packages to copy: Node, SCSS, React, several entries, a monorepo            |

The options of the command are in [`ms-cli node-sourcer`](../cli/docs/node-sourcer.md).

For an AI agent, all of it in one file: https://mainset.io/en/docs/builder-rslib/llms-full.txt

## Requirements

- Node 26.15.1 or later to build. The built package runs wherever its code does.
- `@mainset/cli` from 0.8 and `@mainset/dev-stack-fe` from 0.3, both below 1.0.

## License

[CC BY-NC 4.0](./LICENSE): free to use and change with attribution, not for commercial purposes.
