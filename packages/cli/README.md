# @mainset/cli

One command, `ms-cli`, to build, serve, lint and test web apps and npm packages.

## Install

```bash
npm install -D @mainset/cli @mainset/dev-stack-fe
```

`@mainset/dev-stack-fe` has the configs of the linters and of TypeScript. What else you install depends on what you make:

| You make                              | Also install                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| A web app                             | [`@mainset/bundler-webpack`](../bundler-webpack/README.md)                        |
| A package with styles or components   | [`@mainset/builder-rslib`](../builder-rslib/README.md)                            |
| A package with TypeScript only        | nothing                                                                           |
| Anything you run `ms-cli lint` in     | `eslint` and `stylelint` ([`init --mode config`](./docs/init.md) installs them)   |
| A server-rendered app, for production | `@mainset/cli` in `dependencies`: it is the server ([more](./docs/production.md)) |

Vitest and Playwright come with the CLI as optional dependencies.

## Quick start

A new React app with server rendering:

```bash
npx @mainset/cli init my-app
cd my-app
cp .env.example .env
npm install
npm run dev
```

It runs at http://localhost:3000.

In a project you already have, add the commands you need to `package.json`:

```json
{
  "scripts": {
    "dev": "cross-env NODE_ENV=development ms-cli web-app --exec serve",
    "build": "ms-cli web-app --exec build",
    "serve": "ms-cli web-app --exec serve-static",
    "lint": "ms-cli lint",
    "check": "ms-cli source-code --exec check",
    "test": "ms-cli test"
  }
}
```

> [!WARNING]
> In a terminal, type `npx @mainset/cli <command>`, not `npx ms-cli`. Where `@mainset/cli` is not installed, `npx ms-cli` downloads and runs an unrelated package with that name.

`ms-cli --help` lists the commands, `ms-cli <command> --help` the options of one, `ms-cli --version` prints the version.

## Documentation

| Page                                            | What is in it                                                              |
| ----------------------------------------------- | -------------------------------------------------------------------------- |
| [`ms-cli init`](./docs/init.md)                 | Create an app, or add the configuration files to a project                 |
| [`ms-cli web-app`](./docs/web-app.md)           | Build a web app, run its dev server, serve the build                       |
| [Server rendering](./docs/ssr-server.md)        | Render pages on the server: status, headers, cookies, redirects, errors    |
| [Proxy](./docs/proxy.md)                        | Forward requests from the app's address to an API                          |
| [Environment variables](./docs/environment.md)  | `NODE_ENV`, `PORT`, `.env`, and what is fixed when you build               |
| [Production](./docs/production.md)              | Deploy an app: Docker, the static server's config, reverse proxy, restarts |
| [`ms-cli source-code`](./docs/source-code.md)   | Compile a package with TypeScript, or check its types                      |
| [`ms-cli node-sourcer`](./docs/node-sourcer.md) | Build a package with Rslib                                                 |
| [`ms-cli lint`](./docs/lint.md)                 | Lint with ESLint and Stylelint, everything or only what changed            |
| [`ms-cli test`](./docs/test.md)                 | Unit, integration and e2e tests, with a coverage report                    |
| [`ms-cli purge`](./docs/purge.md)               | Remove `node_modules` and `dist` folders                                   |
| [Runtime API](./docs/runtime-api.md)            | What you can import from the package                                       |
| [Troubleshooting](./docs/troubleshooting.md)    | Every error and warning, and what to do                                    |

For an AI agent, all of it in one file: https://mainset.io/en/docs/cli/llms-full.txt

## Requirements

- Node 26.15.1 or later.
- `@mainset/dev-stack-fe` 0.3 or later, an optional peer. It has the configs of the linters and of TypeScript, and the compiler that `source-code` and `node-sourcer` use.

## License

[CC BY-NC 4.0](./LICENSE): free to use and change with attribution, for non-commercial purposes.
