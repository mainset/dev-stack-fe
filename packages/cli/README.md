# @mainset/cli

`ms-cli`: one command line to build, run, lint and test every mainset project,
front end and back end, with the same tools and the same settings.

## Install

```bash
pnpm add -D @mainset/cli
```

`ms-cli lint` and the build commands also need `@mainset/dev-stack-fe`, web apps
`@mainset/bundler-webpack`, and packages built with Rslib
`@mainset/builder-rslib`. `ms-cli init --mode config` sets up a new project.

The test tools (Vitest, Playwright) come with the CLI as **optional**
dependencies. An app that needs `@mainset/cli` in production leaves them out of
its image with `pnpm deploy --prod --no-optional`.

## Documentation

| Command                                       | What it does                                                 |
| --------------------------------------------- | ------------------------------------------------------------ |
| [`ms-cli test`](docs/test.md)                 | Runs unit, integration and e2e tests, with a coverage report |
| [`ms-cli lint`](docs/lint.md)                 | Lints JS / TS with ESLint and SCSS with Stylelint            |
| [`ms-cli web-app`](docs/web-app.md)           | Builds and serves a web app (SSR or CSR) with webpack        |
| [`ms-cli node-sourcer`](docs/node-sourcer.md) | Builds a package with Rslib                                  |
| [`ms-cli source-code`](docs/source-code.md)   | Compiles a package, or checks its types, with TypeScript     |
| [`ms-cli init`](docs/init.md)                 | Creates an app, or adds the configuration files to a project |
| [`ms-cli purge`](docs/purge.md)               | Removes `node_modules` and `dist` folders                    |

`ms-cli <command> --help` lists a command's options.

`NODE_ENV` is `production` unless you set it to `development`. `ms-cli test`
always uses `test`.
