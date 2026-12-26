# `ms-cli web-app`

Builds a web app with webpack, runs its dev server, and serves the build in production.

```bash
NODE_ENV=development ms-cli web-app --exec serve   # dev server
ms-cli web-app --exec build                        # production build, in dist/
ms-cli web-app --exec serve-static                 # serves that build
```

`build` and `serve` need [`@mainset/bundler-webpack`](../../bundler-webpack/README.md). `serve-static` needs only `@mainset/cli`.

| Option                | Type                               | Default                                   | Meaning                                                                             |
| --------------------- | ---------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------- |
| `-e, --exec <type>`   | `build`, `serve` or `serve-static` | required                                  | What to do                                                                          |
| `--serveMode <mode>`  | `ssr` or `csr`                     | `ssr`                                     | Where pages are rendered: on the server, or in the browser                          |
| `-c, --config <path>` | path                               | see [Config files](#config-files)         | The webpack config. With `serve-static --serveMode csr`: the static server's config |
| `--inspect [address]` | `port` or `host:port`              | off. Without an address: `127.0.0.1:9229` | `serve`, SSR: debug the code that renders on the server                             |
| `--watch`             | flag                               | off                                       | `serve-static`: start the server again when its files change                        |
| `--no-open`           | flag                               | off                                       | `serve`, CSR: don't open the browser. The SSR dev server never opens it             |

An option that doesn't fit the mode is ignored.

The mode is not remembered: give `serve-static` the same `--serveMode` as the build.

## What each one does

| `--exec`       | SSR                                                                                              | CSR                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `build`        | Empties `dist`, writes the browser's files to `dist/public` and the server's to `dist/private`   | Empties `dist`, writes the browser's files there                                                                    |
| `serve`        | Builds into `dist` on every change, renders each page with the latest build, reloads the browser | webpack-dev-server: builds in memory, updates the page in place                                                     |
| `serve-static` | Runs the server of [`config/ssr-server.config.mts`](./ssr-server.md), as it was built            | Serves `dist`, and `dist/index.html` for page URLs that match no file ([config](./production.md#the-static-server)) |

Both dev servers and both production servers listen on `PORT`, or 3000. See [Environment variables](./environment.md).

> [!IMPORTANT]
> `NODE_ENV` is `production` unless you set it. Set `NODE_ENV=development` for `serve`: without it you get minified code and no source maps.

## Files of the app

None of the config files is required, except `config/ssr-server.config.mts` in SSR mode.

| File                                    | What it is                                             |
| --------------------------------------- | ------------------------------------------------------ |
| `src/index.ssr.ts`, else `src/index.ts` | The browser's entry in SSR mode                        |
| `src/index.csr.ts`, else `src/index.ts` | The browser's entry in CSR mode                        |
| `src/index.template.html`               | The page's HTML. The build adds the scripts and styles |
| `src/styles/global.css`, `global.scss`  | Loaded before the app's code, if they exist            |
| `public/`                               | Copied into the build as it is, if it exists           |

### Config files

| File                                           | Read by                                                                                |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| `config/webpack.config.mjs`                    | `build` and `serve`. Without it: the preset of `@mainset/bundler-webpack`              |
| `config/ssr-server.config.mts`                 | SSR mode: [how pages are rendered](./ssr-server.md). It is compiled into the build     |
| `config/proxy.config.mjs`                      | [Requests forwarded to an API](./proxy.md)                                             |
| `config/serve-static.config.mjs`, else `.json` | `serve-static --serveMode csr`: [the static server](./production.md#the-static-server) |
| `.env`                                         | Every `web-app` command: [environment variables](./environment.md#the-env-file)        |

A path given to `--config` must exist. The command never falls back to the preset because of a typo.

## Recipes

### Scripts for package.json

```json
{
  "scripts": {
    "dev": "cross-env NODE_ENV=development ms-cli web-app --exec serve",
    "build": "ms-cli web-app --exec build",
    "serve": "ms-cli web-app --exec serve-static"
  }
}
```

For a client-rendered app, add `--serveMode csr` to all three. `cross-env` sets the variable on Windows too.

### Use another port

```bash
PORT=4000 NODE_ENV=development ms-cli web-app --exec serve
```

A `listenPort` in the server's config wins over `PORT`.

### Debug the server code

```bash
NODE_ENV=development ms-cli web-app --exec serve --inspect
```

Open `chrome://inspect` in Chrome, or attach your editor to port 9229. The port stays the same after a rebuild, and the debugger can attach again.

`NODE_OPTIONS=--inspect` debugs the dev server itself, not your code. `--inspect 0.0.0.0:9229` lets anyone who reaches the port run code on your computer: use it only inside a container.

### Try a production build and edit it

```bash
ms-cli web-app --exec build && ms-cli web-app --exec serve-static --watch
```

The server starts again when the files it loaded change. Don't use `--watch` in production: after a crash it waits for a file to change, and nothing starts the server again.

### Run the dev server without opening a browser

```bash
NODE_ENV=development ms-cli web-app --exec serve --serveMode csr --no-open
```

## Common mistakes

| You see                                                        | Why                                                    | What to do                                         |
| -------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------- |
| `Cannot find module '…/dist/private/ssr-server.config.mjs'`    | `serve-static` in SSR mode, with no SSR build          | Run `--exec build` first, or add `--serveMode csr` |
| `Cannot GET /`                                                 | `serve-static --serveMode csr` with no CSR build       | Run `--exec build --serveMode csr` first           |
| The served build is slow and not minified                      | The SSR dev server ran last. It writes into `dist` too | Run `--exec build` before `serve-static`           |
| A change in `.env` or `config/webpack.config.mjs` does nothing | They are read once, at the start                       | Restart the dev server                             |

More messages: [Troubleshooting](./troubleshooting.md).
