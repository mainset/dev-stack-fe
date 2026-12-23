# `ms-cli source-code`

Compiles a package with TypeScript, file by file.

```bash
ms-cli source-code --exec compile
ms-cli source-code --exec watch
```

| Option                | Meaning                        |
| --------------------- | ------------------------------ |
| `-e, --exec <type>`   | Required: `compile` or `watch` |
| `-c, --config <path>` | Default: `./tsconfig.json`     |

`compile` empties `dist` first; `watch` keeps it.

With `@mainset/dev-stack-fe/tsconfig--esm`, JavaScript goes to `dist/esm` and
declarations to `dist/types`, without the tests. With `"noEmit": true` in the
config, the command only checks the types.
