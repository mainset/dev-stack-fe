# `ms-cli web-app`

Builds and serves a web app with webpack (`@mainset/bundler-webpack`).

```bash
ms-cli web-app --exec build          # production build, in dist/
ms-cli web-app --exec serve          # dev server, rebuilds on every change
ms-cli web-app --exec serve-static   # serves the build
```

| Option                | Meaning                                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `-e, --exec <type>`   | Required: `build`, `serve` or `serve-static`                                                               |
| `--serveMode <mode>`  | `ssr` (pages rendered on the server, the default) or `csr` (in the browser)                                |
| `-c, --config <path>` | The webpack config; with `serve-static --serveMode csr`, the server's config                               |
| `--inspect [address]` | With `serve` in SSR mode: debug the server code at `[host:]port`. Default: `127.0.0.1:9229`                |
| `--watch`             | With `serve-static`: start the server again when its files change. Without it, a server that crashes exits |

Set `NODE_ENV=development` for `serve`. The command also reads the project's
`.env` file.

## Config files

All are optional: without them, the presets are used.

| File                                          | Used by                                        |
| --------------------------------------------- | ---------------------------------------------- |
| `config/webpack.config.mjs`                   | `build` and `serve`                            |
| `config/ssr-server.config.mts`                | SSR mode: the port, and how a page is rendered |
| `config/serve-static.config.mjs` (or `.json`) | `serve-static --serveMode csr`                 |
