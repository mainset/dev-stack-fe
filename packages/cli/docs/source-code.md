# `ms-cli source-code`

Compiles a package with TypeScript, file by file, or only checks its types.

```bash
ms-cli source-code --exec compile   # writes dist/
ms-cli source-code --exec watch     # again on every change
ms-cli source-code --exec check     # only reports type errors
```

| Option                | Type                          | Default           | Meaning                              |
| --------------------- | ----------------------------- | ----------------- | ------------------------------------ |
| `-e, --exec <type>`   | `compile`, `watch` or `check` | required          | What to do                           |
| `-c, --config <path>` | path                          | `./tsconfig.json` | The TypeScript config. It must exist |

| `--exec`  | `dist`                                                                                             | Ends                       |
| --------- | -------------------------------------------------------------------------------------------------- | -------------------------- |
| `compile` | Emptied first, then written as the config says. With `noEmit` in the config, the same as `check`   | Fails if there is an error |
| `watch`   | Kept, and files are replaced. A deleted source file leaves its old output until the next `compile` | When you stop it           |
| `check`   | Not touched                                                                                        | Fails if there is an error |

The compiler is the one `@mainset/dev-stack-fe` comes with, which [its configs](../../dev-stack-fe/docs/typescript.md) are made for. Without that package it is the project's own `typescript`.

## Recipes

### A package in TypeScript only

```json
{
  "name": "my-package",
  "version": "1.0.0",
  "type": "module",
  "files": ["dist"],
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "import": "./dist/esm/index.js"
    }
  },
  "scripts": {
    "build": "ms-cli source-code --exec compile",
    "dev": "ms-cli source-code --exec watch",
    "check": "ms-cli source-code --exec check"
  }
}
```

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--esm",
  "include": ["src"]
}
```

The first file is `package.json`, the second `tsconfig.json`. With this config JavaScript goes to `dist/esm` and type declarations to `dist/types`. Tests (`__tests__` folders) and `e2e` are left out.

For CommonJS, one bundled file, SCSS or React components, use [`ms-cli node-sourcer`](./node-sourcer.md).

### Check the types of a web app

webpack removes the types without checking them. Check them in CI, and before a commit:

```bash
ms-cli source-code --exec check
```

The server's config is code too: have it in the `tsconfig.json`, `"include": ["src", "config"]`.

### Check the tests of a package too

The config above leaves the tests out. A second one, `tsconfig.check.json`, has them:

```json
{
  "extends": "@mainset/dev-stack-fe/tsconfig--esm",
  "include": ["src"],
  "exclude": ["dist"]
}
```

```bash
ms-cli source-code --exec check --config ./tsconfig.check.json
```

## Common mistakes

| You see                                                        | Why                                                              | What to do                                                               |
| -------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `TypeScript is not installed`                                  | Neither `@mainset/dev-stack-fe` nor `typescript` is there        | `npm install -D @mainset/dev-stack-fe`                                   |
| `has "noEmit": the types are checked, and no file is written`  | The config only checks types, as the one of a web app            | Use `--exec check`, or remove `noEmit` to get files                      |
| `the config "…" does not exist.`                               | A wrong `--config`, or the command runs in another folder        | Paths start from the current folder                                      |
| Old files in `dist`                                            | `watch` never deletes                                            | Run `--exec compile`                                                     |
| `Relative import paths need explicit file extensions` (TS2835) | The config is for ES modules on Node, which need the file's name | Write `./add.js` to import `add.ts`: it is the name of the compiled file |
