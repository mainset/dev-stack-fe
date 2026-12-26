# Build targets and output files

What each build target makes from your source, which files it writes, and what stays out of them.

```bash
ms-cli node-sourcer --exec build --target web
```

## The three targets

|                              | `node` (default)                 | `web`                          | `react`                        |
| ---------------------------- | -------------------------------- | ------------------------------ | ------------------------------ |
| For                          | Node, or code that runs anywhere | The browser                    | React components               |
| TypeScript, JavaScript, JSON | yes                              | yes                            | yes                            |
| CSS, SCSS, Sass              | no                               | yes, with CSS Modules          | yes, with CSS Modules          |
| JSX                          | no                               | no                             | yes, no `import React` needed  |
| Images, fonts                | as files                         | as files                       | as files                       |
| `*.source.svg`               | as text                          | as text                        | as text                        |
| Node's own modules (`fs`)    | stay as imports                  | an error in a bundle           | an error in a bundle           |
| Syntax                       | left as written                  | [for your browsers](#browsers) | [for your browsers](#browsers) |

`react` has everything `web` has, and `web` everything `node` has. If the package has an `rslib.config.mts`, the function called there decides, and `--target` is ignored: see [Configuration](./configuration.md).

Every target writes:

| Folder       | What is in it                                                |
| ------------ | ------------------------------------------------------------ |
| `dist/esm`   | ES modules, `.mjs`                                           |
| `dist/cjs`   | CommonJS, `.cjs`                                             |
| `dist/types` | Type declarations, `.d.ts` for `.ts` and `.d.mts` for `.mts` |

The JavaScript is not minified and has no source maps: the app that uses the package minifies it. `NODE_ENV` doesn't change it.

## One bundle

Without `--bundless`, the build starts from one file, the first of `src/index.mts`, `src/index.ts` and `src/index.tsx` that exists. It joins everything that file imports.

| Output                     | What it is                                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `dist/esm/index.mjs`       | The code. An `import()` in it gets a file of its own                                                                  |
| `dist/esm/css/main.css`    | All the styles, with `web` and `react`. The code doesn't import it: [the app does](./types-and-assets.md#in-a-bundle) |
| `dist/esm/static/<kind>/…` | Imported files: `svg`, `image`, `font`, `media`, `assets`                                                             |

`dist/cjs` has the same files, with `.cjs`.

A bundle suits Node libraries and small packages. More than one start file: [Several entries](./recipes.md#several-entries).

## One file for each source file

With `--bundless`, every file in `src` is compiled on its own, also the ones that nothing imports. An app takes only the files it uses, each component brings its own styles, and `'use client'` stays at the top of its file. In a bundle that line is lost.

| In `src`                          | In `dist/esm`                                                               |
| --------------------------------- | --------------------------------------------------------------------------- |
| `button/button.tsx`               | `button/button.mjs`                                                         |
| `button/button.module.scss`       | `button/button.module.mjs`, the class names, and `button/button_module.css` |
| `base.scss`                       | `base.css`                                                                  |
| `_mixins.scss`, with no CSS in it | nothing                                                                     |
| `logo.svg`                        | `logo.mjs`, the URL, and `static/svg/logo.svg`                              |
| `icon.source.svg`                 | `icon.source.mjs`, the text of the SVG                                      |
| `globals.d.ts`                    | nothing. TypeScript doesn't copy it to `dist/types` either                  |
| `__tests__/…`                     | nothing                                                                     |
| `button.test.ts`                  | `button.test.mjs`. Only `__tests__` folders are left out for you            |
| `page.html`, `notes.md`           | nothing: the build fails: [leave them out](./recipes.md#leave-files-out)    |

Give an image and a script in one folder different names: `logo.ts` and `logo.svg` would both become `logo.mjs`. A stylesheet can share the name of a script.

The folders are those of `src`, the same in `dist/esm`, `dist/cjs` and `dist/types`.

## What stays external

A package you import is copied into a bundle, or stays an `import` that the user's install must satisfy. Its place in `package.json` decides:

| Listed in              | In a bundle       | With `--bundless` |
| ---------------------- | ----------------- | ----------------- |
| `dependencies`         | copied            | stays an `import` |
| `peerDependencies`     | stays an `import` | stays an `import` |
| `optionalDependencies` | stays an `import` | stays an `import` |
| `devDependencies`      | stays an `import` | stays an `import` |
| nowhere                | copied, if found  | stays an `import` |

- Put what your code needs in `dependencies`, and what the app must share with you, such as `react`, in `peerDependencies`.
- An import of a `devDependency` works on your machine and fails for your users, who don't have it. Only `import type` is safe there.
- To keep `dependencies` as imports in a bundle: [Configuration](./configuration.md#keep-dependencies-external).

## Types

TypeScript writes the declarations after the JavaScript is built, with the settings in `tsconfig.build-type.json` at the root of the package. The file is required, and an error in the types fails the build.

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--type-only",
  "compilerOptions": {
    "types": ["@mainset/builder-rslib/global-types", "node"]
  },
  "include": ["src"]
}
```

- `types`: [`@mainset/builder-rslib/global-types`](./types-and-assets.md) when you import styles or images, `node` (from `@types/node`) when you use Node.
- The preset leaves `__tests__` folders out. An `exclude` of your own replaces its list, so repeat them. The `exclude` in `rslib.config.mts` doesn't change the declarations.
- The preset resolves imports as Node does: with `"type": "module"`, and the extension of the output, `./button.js`.
- The declarations are those of an ES module. TypeScript code that loads the package with `require` needs `"module": "nodenext"`.

More about the preset: [TypeScript](../../dev-stack-fe/docs/typescript.md#library-built-with-rslib).

## Browsers

`web` and `react` compile the JavaScript and the CSS for the browsers of your package:

```txt
# .browserslistrc
chrome >= 100
firefox >= 100
safari >= 15.4
```

- The list can also be in `package.json`, as `browserslist`. A file in a parent folder counts too, so a monorepo can have one at its root.
- Without a list, the syntax stays as you wrote it.
- Only syntax changes. Missing browser functions are not added.
- `node` doesn't read the list. For an old Node version, [set it in the config](./configuration.md#compile-for-a-node-version).

## Watch mode

```bash
ms-cli node-sourcer --exec watch --target react --bundless
```

| You                        | What happens                                                                   |
| -------------------------- | ------------------------------------------------------------------------------ |
| start it                   | `dist` is not emptied, so an app that uses the package keeps finding its files |
| change or add a file       | It is built again, with its types                                              |
| change `rslib.config.mts`  | The build starts again with it                                                 |
| make an error in the types | It is printed, the JavaScript is still written, and the watch goes on          |
| delete a file              | Its output stays until the next `--exec build`                                 |

`--exec build` empties `dist` first. A failed build leaves it empty or incomplete.

## Common mistakes

| You see                                                              | Why                                                                                | What to do                                                                         |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `Can't resolve the entry "…/src/index.mts"`                          | A bundle needs `src/index.mts`, `index.ts` or `index.tsx`                          | Add one, or [name another `index`](./configuration.md#what-replaces-and-what-adds) |
| `The specified path does not exist: '…/tsconfig.build-type.json'`    | The types need that file                                                           | Add it, as [above](#types)                                                         |
| `Module parse failed` for a `.scss` file                             | `--target node`, the default, doesn't read SCSS                                    | `--target web` or `react`                                                          |
| `React is not defined` in the app                                    | The components were built with `node` or `web`                                     | `--target react`                                                                   |
| `Module parse failed` for an HTML or Markdown file                   | `--bundless` compiles every file of `src`                                          | [`exclude`](./recipes.md#leave-files-out)                                          |
| `Can't resolve 'path'`, or `Reading from "node:fs" is not handled`   | A bundle for the browser uses a module of Node                                     | `--target node`                                                                    |
| The warning `Duplicate entry logo from src/logo.ts and src/logo.svg` | With `--bundless` both become `logo.mjs`, and one is lost. The build still passes  | Rename one                                                                         |
| `Module "…/data.mjs" is not of type "json"`                          | With `--bundless` a JSON file becomes a module, but its import still asks for JSON | Build a bundle, or keep the data in a `.ts` file                                   |
| The build passes, and the package fails with `Cannot find package`   | The code imports something from `devDependencies`                                  | Move it to `dependencies` or `peerDependencies`                                    |
