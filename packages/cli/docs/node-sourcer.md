# `ms-cli node-sourcer`

Builds a package for npm with Rslib (`@mainset/builder-rslib`): ES modules,
CommonJS and type declarations.

```bash
ms-cli node-sourcer --exec build
ms-cli node-sourcer --exec watch
ms-cli node-sourcer --exec build --target web --bundless
```

| Option                | Meaning                                                               |
| --------------------- | --------------------------------------------------------------------- |
| `-e, --exec <type>`   | Required: `build` or `watch`                                          |
| `-t, --target <name>` | `node` (default), `web` (adds SCSS) or `react`                        |
| `--bundless`          | Compile each source file on its own, instead of one bundle            |
| `-c, --config <path>` | Default: `./rslib.config.mts`. Without that file, the target's preset |

`build` empties `dist` first. `watch` keeps it, so whatever imports the package
meanwhile never finds its files missing.

Type declarations are built with the project's `tsconfig.build-type.json`.
Tests (`__tests__` folders) are left out of the JavaScript; leave them out of
the declarations with `"exclude": ["src/**/__tests__/**"]` in that file, unless
it extends `@mainset/dev-stack-fe/tsconfig--type-only` without an `exclude` of
its own.
