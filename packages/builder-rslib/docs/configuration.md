# Configuration

How to change what the build does, with an Rslib config that starts from one of the presets.

```ts
// rslib.config.mts
import { generateReactRslibConfig } from '@mainset/builder-rslib';

export default generateReactRslibConfig(
  {
    output: { sourceMap: true },
  },
  { formats: ['esm'], exclude: ['**/*.stories.tsx'] },
);
```

`ms-cli node-sourcer` finds `rslib.config.mts` at the root of the package. For another name or folder: `--config ./config/rslib.config.mts`. Without a config, the preset of `--target` is used as it is.

## The three functions

Each one returns a complete Rslib config. The one you call sets the target, and `--target` is then ignored.

| Function                         | Starts from the preset of |
| -------------------------------- | ------------------------- |
| `generateNodeSourcerRslibConfig` | `--target node`           |
| `generateWebPackageRslibConfig`  | `--target web`            |
| `generateReactRslibConfig`       | `--target react`          |

All take the same arguments, both optional: `(config, options)`.

| Argument          | Type                       | Default | Meaning                                                                                                      |
| ----------------- | -------------------------- | ------- | ------------------------------------------------------------------------------------------------------------ |
| `config`          | `Omit<RslibConfig, 'lib'>` | `{}`    | Any [option of Rslib](https://rslib.rs/config/), except `lib`                                                |
| `options.formats` | `('esm' \| 'cjs')[]`       | both    | The formats to build                                                                                         |
| `options.exclude` | `string[]`                 | `[]`    | Files that are not built, as globs that start at `src`. For `--bundless`: a bundle has only what is imported |

`--bundless` is not in the config: give it to the command.

## What replaces and what adds

Your config is merged into the preset:

| In your config                | What happens                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| An object                     | Merged with the one of the preset, key by key                                                 |
| An array, such as `plugins`   | Joined: the preset's items first, then yours. A plugin you add leaves Sass and React in place |
| `source.entry`                | An entry of the same name replaces the preset's `index`. Another name is added to it          |
| `output.overrideBrowserslist` | Replaces the list from `.browserslistrc`                                                      |
| Any other value               | Replaces the preset's, `undefined` too                                                        |
| `lib`                         | A type error, and ignored: use `formats`, or [change one format](#change-one-format)          |

The presets set these options:

| Option                                       | `node`                                                           | `web` and `react`                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `mode`                                       | `NODE_ENV`, or `production`                                      | the same                                                                                        |
| `source.entry.index`                         | `src/index.mts`, `.ts` or `.tsx`; all of `src` with `--bundless` | the same                                                                                        |
| `output.target`                              | `node`                                                           | `web`                                                                                           |
| `output.autoExternal`                        | all but `dependencies`                                           | the same                                                                                        |
| `output.distPath.root`                       | `dist`, and `dist/esm`, `dist/cjs` for each format               | the same                                                                                        |
| `output.cleanDistPath`                       | `false`: the command empties `dist`                              | the same                                                                                        |
| `output.filename.css`                        |                                                                  | `css/main.css` for `index`, `css/<entry>.css` for another [entry](./recipes.md#several-entries) |
| `output.overrideBrowserslist`                |                                                                  | from `.browserslistrc`                                                                          |
| `tools.cssLoader.modules.namedExport`        |                                                                  | `true`                                                                                          |
| `tools.cssLoader.modules.localIdentHashSalt` |                                                                  | the package's name: part of the hash in class names                                             |
| `lib[].outBase`                              | with `--bundless`: `src`                                         | the same                                                                                        |
| `plugins`                                    | `*.source.svg` as text                                           | the same, and Sass. `react` adds React                                                          |

## Recipes

### Build ES modules only

```ts
// rslib.config.mts
import { generateNodeSourcerRslibConfig } from '@mainset/builder-rslib';

export default generateNodeSourcerRslibConfig({}, { formats: ['esm'] });
```

Take `require` out of the `exports` in `package.json` too. The whole package: [ES modules only](./recipes.md#es-modules-only).

### Keep dependencies external

A bundle copies the packages in `dependencies`. To leave them as imports, which the user's install then provides:

```ts
// rslib.config.mts
import { generateNodeSourcerRslibConfig } from '@mainset/builder-rslib';

export default generateNodeSourcerRslibConfig({
  output: { autoExternal: { dependencies: true } },
});
```

### Compile for a Node version

`node` leaves the syntax as written. To support an older version:

```ts
// rslib.config.mts
import { generateNodeSourcerRslibConfig } from '@mainset/builder-rslib';

export default generateNodeSourcerRslibConfig({
  output: { overrideBrowserslist: ['node >= 20'] },
});
```

### Give class names a prefix

To see in the browser which package a class comes from:

```ts
// rslib.config.mts
import { generateReactRslibConfig } from '@mainset/builder-rslib';

export default generateReactRslibConfig({
  output: {
    cssModules: { localIdentName: 'acme-ui-[local]-[hash:base64:6]' },
  },
});
```

### Two images with one name

```ts
// rslib.config.mts
import { generateWebPackageRslibConfig } from '@mainset/builder-rslib';

export default generateWebPackageRslibConfig({
  output: {
    filename: { image: '[name].[contenthash:8][ext]' },
  },
});
```

`svg`, `font`, `media` and `assets` take the same pattern.

### Put a value in when you build

```ts
// rslib.config.mts
import { generateNodeSourcerRslibConfig } from '@mainset/builder-rslib';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('./package.json', 'utf8')) as {
  version: string;
};

export default generateNodeSourcerRslibConfig({
  source: { define: { __VERSION__: JSON.stringify(version) } },
});
```

```ts
// src/version.ts
declare const __VERSION__: string;

export const version = __VERSION__;
```

> [!WARNING]
> Everything in the package is public. That includes values from `define`, and variables whose name starts with `PUBLIC_` in a `.env` file next to `package.json`: Rslib writes them into the code in place of `process.env.PUBLIC_…`. Never give either a secret. `process.env.NODE_ENV` stays in the code, for the app to set.

### Change one format

`lib` of the result has one item for each format. Change it after the function has run:

```ts
// rslib.config.mts
import { generateWebPackageRslibConfig } from '@mainset/builder-rslib';
import type { RslibPresetConfig } from '@mainset/builder-rslib';

const preset = generateWebPackageRslibConfig();

const config: RslibPresetConfig = {
  ...preset,
  lib: preset.lib.map((lib) => ({
    ...lib,
    banner: { js: '/*! Acme UI, MIT */' },
  })),
};

export default config;
```

More, each with a whole package: [leave files out](./recipes.md#leave-files-out), [copy files](./recipes.md#copy-files), [several entries](./recipes.md#several-entries).

## Types

```ts
import type {
  GenerateRslibConfigOptions,
  RslibConfig,
  RslibPresetConfig,
} from '@mainset/builder-rslib';
```

| Type                         | What it is                                                        |
| ---------------------------- | ----------------------------------------------------------------- |
| `RslibConfig`                | A config of Rslib, as `@rslib/core` exports it                    |
| `RslibPresetConfig`          | What the functions return: an `RslibConfig` that always has `lib` |
| `GenerateRslibConfigOptions` | The second argument: `{ formats, exclude }`                       |

The package also exports `./global-types`, the [types of styles and images](./types-and-assets.md), and `./package.json`.

## Common mistakes

| You see                                              | Why                                                                        | What to do                                                                 |
| ---------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `--target` changes nothing                           | The package has an `rslib.config.mts`                                      | Call the function of that target                                           |
| The config changes nothing                           | Its name isn't `rslib.config.mts`                                          | Rename it, or `--config`                                                   |
| `the config "…" does not exist`                      | `--config` names a file that isn't there. The last build in `dist` is kept | Correct the path                                                           |
| A format in `lib` isn't built                        | `lib` is ignored                                                           | `formats`                                                                  |
| `exclude` changes nothing                            | The build makes a bundle, or the glob starts at the package's folder       | Start the glob at `src`: `'**/*.html'`, not `'src/**/*.html'`              |
| `Duplicate entry … may lead to the incorrect output` | `source.entry` adds a file that `--bundless` already builds                | Remove the entry: with `--bundless`, `exports` in `package.json` is enough |
