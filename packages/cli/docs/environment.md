# Environment variables

Which variables the CLI reads and sets, when the .env file is loaded, and which values are fixed when you build.

```bash
# .env
API_URL=https://api.example.com
PORT=4000
```

```bash
ms-cli web-app --exec serve-static   # listens on 4000, and the server code sees API_URL
```

## Variables you can set

| Variable                  | Values                        | Default      | Read by                                                                                                         |
| ------------------------- | ----------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                | `production` or `development` | `production` | Every command except `test`                                                                                     |
| `PORT`                    | 0 to 65535                    | `3000`       | Every server of `web-app`. `listenPort` in the server's config wins                                             |
| `E2E_BASE_URL`            | URL                           | none         | `test --exec e2e`: [the address to test](./test.md#e2e-tests)                                                   |
| `CI`                      | any                           | none         | `test --exec e2e`: a forgotten `test.only` fails; on Linux, `--install-browsers` also installs system libraries |
| `NO_COLOR`, `FORCE_COLOR` | any                           | none         | The webpack report of the SSR dev server: without colours, or with them when it is not a terminal               |

### NODE_ENV

- Not set: the CLI warns and uses `production`.
- Another value, such as `staging`: the CLI warns and uses `production`. Name your environments with a variable of your own.
- `ms-cli test` always sets `test` for unit and integration tests.
- In `.env` it does nothing: it is decided before the file is read.

## The .env file

`ms-cli web-app` loads the `.env` file of the current folder, for `build`, `serve` and `serve-static`. No other command does.

- **The real environment wins.** A variable that is already set keeps its value.
- Only `.env` is read, not `.env.local` or `.env.production`.
- It is read once, at the start. Restart the command after a change.
- Without the file you see `[MISSING_ENV_FILE] missing file (.env)`. It is not an error: in production, variables usually come from the host.
- The syntax is that of [dotenvx](https://dotenvx.com/docs).

> [!WARNING]
> Keep `.env` out of Git and out of Docker images. Commit a `.env.example` with the names and no secrets.

## Build time and run time

| Code                                                 | `process.env.NODE_ENV`    | Other variables                       |
| ---------------------------------------------------- | ------------------------- | ------------------------------------- |
| In the browser                                       | fixed when you build      | don't exist: `process is not defined` |
| `config/ssr-server.config.mts` and what it imports   | fixed when you build      | read when the server runs             |
| `config/serve-static.config.mjs` and what it imports | read when the server runs | read when the server runs             |
| `config/webpack.config.mjs`                          | read when you build       | read when you build                   |

So one build of a server-rendered app can run in every environment: give each its own variables. A value the browser needs is either built in, or sent by the server.

### Give the browser a value when you build

```js
// config/webpack.config.mjs
import {
  BuildConstantsPlugin,
  generateEnvBasedWebpackConfig,
} from '@mainset/bundler-webpack';

export default generateEnvBasedWebpackConfig({
  plugins: [new BuildConstantsPlugin({ API_URL: process.env.API_URL })],
});
```

```ts
// src/@types/build-constants.d.ts
declare const API_URL: string | undefined;
```

The app's code reads `API_URL`, with no `process.env`.

> [!WARNING]
> Everything in the browser's files is public. Never build in a secret.

## Types

`@mainset/cli/process-env-type` types `process.env.NODE_ENV` as `'development' | 'production' | undefined`, and exports the type `ProcessEnvBase`. Import it once, and add the names of your own variables:

```ts
// src/@types/process-env.d.ts
import '@mainset/cli/process-env-type';

declare global {
  namespace NodeJS {
    interface ProcessEnv {
      API_URL?: string;
    }
  }
}
```

`@mainset/bundler-webpack/global-types` already imports it.

## Variables the CLI sets

For the tools it starts and their configs. Read them if you need to, but don't set them.

| Variable                              | Value                               | Set for                                                                     |
| ------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------- |
| `MS_CLI__WEBPACK_SERVE_MODE`          | `ssr` or `csr`                      | webpack and its config: the `--serveMode`                                   |
| `MS_CLI__RSLIB_BUNDLESS_MODE`         | `true`, or not set                  | Rslib and its config: `--bundless`                                          |
| `MS_CLI__TEST_KIND`                   | `unit` or `integration`, or not set | Vitest and its config: the `--exec` of `test`                               |
| `MS_CLI__E2E_FOLDER_PATH`             | path                                | Playwright: the `e2e` folder it runs                                        |
| `MS_CLI__SSR_DEV__GENERATION`         | text                                | The app's server under the SSR dev server: the build it serves              |
| `MS_CLI__SSR_DEV__UPSTREAMS_FILENAME` | file name                           | The SSR dev server's build: the list of the other dev servers it depends on |

## Common mistakes

| You see                                              | Why                                                              | What to do                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------- |
| `NODE_ENV is not set. Falling back to "production".` | A reminder                                                       | Nothing for a build. For `serve`, set `NODE_ENV=development`   |
| `The environment variable PORT is not a port: "…".`  | It has a space, a word, or is over 65535                         | Give a number only                                             |
| `process is not defined` in the browser              | Browser code reads `process.env.SOMETHING`                       | [Build the value in](#give-the-browser-a-value-when-you-build) |
| A new value in `.env` is not used                    | The variable is also set in the shell, or the command still runs | Unset it, or restart                                           |
