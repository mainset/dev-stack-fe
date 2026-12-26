# Troubleshooting

The errors and warnings the CLI prints, what each one means and what to do. Search the page for the text you see.

## Install and start

### npx ms-cli runs something else

`npx ms-cli` in a project without `@mainset/cli` downloads and runs an unrelated package named `ms-cli`. Use the full name:

```bash
npx @mainset/cli --version
```

In the scripts of `package.json`, `ms-cli` is right: there it is the installed one.

### A package is not installed

| Message                                                                                                 | What to do                                                                                    |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `"@mainset/bundler-webpack" is not installed — add it to the project's devDependencies.`                | `npm install -D @mainset/bundler-webpack`. `web-app --exec build` and `serve` need it         |
| `"@mainset/builder-rslib" is not installed — …`                                                         | `npm install -D @mainset/builder-rslib`. `node-sourcer` needs it                              |
| `"eslint" is not installed — …`, `"stylelint" is not installed — …`                                     | `npm install -D eslint stylelint`, or [`init --mode config`](./init.md)                       |
| `TypeScript is not installed — add "@mainset/dev-stack-fe" to the project's devDependencies.`           | `npm install -D @mainset/dev-stack-fe`                                                        |
| `"webpack" is not installed: it comes with "@mainset/bundler-webpack". Install the dependencies again.` | Delete `node_modules` and install again. The same for `"@rslib/core"`                         |
| `"vitest" is not installed. It comes with @mainset/cli as an optional dependency: …`                    | Install again without `--omit=optional` or `--no-optional`. The same for `"@playwright/test"` |

### npm hides vite from Vitest

```
the package manager put "vite" where Vitest can't find it. Add "overrides": { "sass-embedded": "^2.2.0" } to the package.json at the root, delete node_modules and the lockfile, and install again.
```

npm put `vite` in the folder of `@mainset/cli`, and a part of Vitest above it. It happens in projects that have `@mainset/bundler-webpack`, because of its version of `sass-embedded`. Vite works with that version, but doesn't list it. Do what the message says:

```json
{
  "overrides": {
    "sass-embedded": "^2.2.0"
  }
}
```

```bash
rm -rf node_modules package-lock.json
npm install
```

In a monorepo this is the `package.json` at the root.

### The command is wrong

| Message                                             | Meaning                                                                                         |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `required option '-e, --exec <type>' not specified` | `web-app`, `source-code` and `node-sourcer` need `--exec`                                       |
| `argument '…' is invalid. Allowed choices are …`    | The value is not one of the list                                                                |
| `the config "…" does not exist.`                    | The path of `--config`, or `./tsconfig.json`, is not there. Paths start from the current folder |
| `… reported errors, see above.`                     | webpack, Rslib or TypeScript failed. Its own message is above                                   |
| `the app needs a name: ms-cli init <appName>`       | See [`ms-cli init`](./init.md#common-mistakes)                                                  |
| `"…" already exists.`                               | `init` never writes an app over a folder                                                        |
| `failed to install the dependencies.`               | The package manager failed. The files are written: run the printed command yourself             |

A build that can't start, because a package or a config is missing, leaves the last `dist` as it is.

## Environment

| Message                                                   | Meaning                                                                                   |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `NODE_ENV is not set. Falling back to "production".`      | Nothing to do for a build. For `web-app --exec serve`, set `NODE_ENV=development`         |
| `Unsupported NODE_ENV "…". Falling back to "production".` | Only `production` and `development` exist. Use another variable to name your environments |
| `[MISSING_ENV_FILE] missing file (.env)`                  | There is no [`.env`](./environment.md#the-env-file). Not an error                         |
| `The environment variable PORT is not a port: "…".`       | `PORT` must be a number up to 65535, with no spaces                                       |

## Servers

### Failed to listen on port

```
[mainset cli] Failed to listen on port 3000: the port is already in use — is another dev server for this app still running?
```

Another program has the port, often the same app in another terminal. Stop it, or choose another port with `PORT=3001`. To find it: `lsof -i :3000` on macOS and Linux, `netstat -ano | findstr :3000` on Windows.

The CSR dev server says it in webpack's words: `Error: listen EADDRINUSE: address already in use`.

### The server doesn't start

| Message                                                                               | What to do                                                                                         |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `Cannot find module '…/dist/private/ssr-server.config.mjs'`                           | There is no SSR build. Run `ms-cli web-app --exec build`, or add `--serveMode csr` for a CSR build |
| `Cannot find module '…/package.json'`                                                 | Start the command in the app's folder, and deploy its `package.json`                               |
| `"…" has no default export with {renderSSRContentByPath}.`                            | Add the default export to [`config/ssr-server.config.mts`](./ssr-server.md)                        |
| `The proxy rule "…" has no target, so it is off. Is an environment variable missing?` | A warning. Set the variable of its `target`, or leave the rule off                                 |

### A request fails

| You see                                                    | What to do                                                                                                       |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `Cannot GET /`                                             | `serve-static --serveMode csr` found no `dist/index.html`. Build with `--serveMode csr`                          |
| `Internal Server Error`                                    | A render function threw. The error is in the server's log                                                        |
| `The HTML template has no empty element with the id "…".`  | Make `rootId` the `id` of an empty element of `src/index.template.html`                                          |
| `The HTML template has no </head> to add the tags before.` | Add a `<head>` to the template, or leave `headTags` out                                                          |
| `Error occurred while trying to proxy: …`, with 504        | The [proxy](./proxy.md) target doesn't answer. Check its address                                                 |
| `process is not defined`, in the browser                   | Browser code reads `process.env`: [build the value in](./environment.md#give-the-browser-a-value-when-you-build) |

## The SSR dev server

Its messages start with `[mainset cli][ssr-dev-server]`.

| Message                                                               | Meaning                                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `The SSR server exited before it was ready (code 1).`                 | The server's code failed as it started. The error is above. It starts again with the next build         |
| `The SSR server exited (…) 3s after it started.`                      | It crashed soon after the start, so it waits for the next build: fix the error and save                 |
| `The SSR server exited (…) after 60s, starting it again.`             | It crashed later. Look for an error nobody catches, above                                               |
| `The app now asks for port …: restart the dev server to move from ….` | `listenPort` changed. The port changes only with a restart                                              |
| `The inspector debugs the dev server, not the SSR render code: …`     | You used `NODE_OPTIONS=--inspect`. For your own code: [`--inspect`](./web-app.md#debug-the-server-code) |
| `--inspect expects [host:]port, e.g. 9229 or 0.0.0.0:9229: got "…"`   | Give a port, or nothing: `--inspect`                                                                    |
| `webpack failed: …`                                                   | webpack itself stopped, not your code: usually `config/webpack.config.mjs` or a plugin                  |

A page that says `The SSR server is starting: this page reloads once it is ready.` needs nothing from you.

### Other dev servers

An app that loads code from other apps when it runs (Module Federation) follows their dev servers, and reloads when they rebuild.

| Message                                                                                                  | Meaning                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Waiting for the dev server of "…" (…) ...`                                                              | It is not up yet, or it stopped. Pages wait 30 seconds for it                                                                                    |
| `The dev server of "…" (…) is not reachable: going on without it, and starting again once it has built.` | Start that app too. Until then its `import()` fails: [give it a fallback](../../bundler-webpack/docs/module-federation.md#when-a-remote-is-down) |
| `"…" (…) is not a mainset dev server: this server won't reload when it changes.`                         | The address is a static server or a CDN. It works, but you reload by hand                                                                        |
| `"…" failed to build (its previous build is still used): …`                                              | Fix the error in that app                                                                                                                        |

## Lint and tests

| Message                                                                                       | What to do                                                                                          |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `Lint failed: ESLint and Stylelint found problems`                                            | The problems are above. `--fix` solves some of them                                                 |
| `No configuration provided for …`, from Stylelint                                             | Add the config files: [`init --mode config`](./init.md#add-the-configuration-files)                 |
| `Linting everything: the linters’ settings or versions changed, or very many files.`          | Nothing: [on purpose](./lint.md#only-the-changed-files)                                             |
| `"--changed": Git doesn't know "…". Fetch it first (a CI checkout has only the last commit).` | Fetch the branch: [`fetch-depth: 0`](./lint.md#in-ci-only-what-the-pull-request-changed)            |
| `"--changed" needs Git: …`                                                                    | Git is not installed                                                                                |
| `No tests in "…" yet.`                                                                        | No file has a name and a folder of [the three kinds](./test.md#the-three-kinds-of-tests). It passes |
| `"…" is outside a "__tests__" folder: move it into one, next to the code it tests`            | Move the file                                                                                       |
| `"…" imports "node:test", whose results Vitest can't see: …`                                  | [Change the import](./test.md#move-from-nodetest)                                                   |
| `--watch, --coverage and --changed are not for e2e tests`                                     | Leave them out                                                                                      |
| `--install-browsers needs "--exec e2e"`                                                       | Add `--exec e2e`                                                                                    |
| `Executable doesn't exist at …`, from Playwright                                              | `ms-cli test --exec e2e --install-browsers`                                                         |
