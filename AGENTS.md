# Working on this repository

For people and AI agents who change the packages. To use them in a project, start with the [README](README.md).

## Structure

| Folder                     | What it is                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------- |
| `packages/cli`             | `@mainset/cli`: the `ms-cli` command and the servers it starts                        |
| `packages/bundler-webpack` | `@mainset/bundler-webpack`: webpack presets, Module Federation                        |
| `packages/builder-rslib`   | `@mainset/builder-rslib`: Rslib presets                                               |
| `packages/dev-stack-fe`    | `@mainset/dev-stack-fe`: shared configs. It ships its sources, there is no build      |
| `packages/toolkit-js`      | `@mainset/toolkit-js`: runtime functions, no dependencies                             |
| `apps/example-react`       | The app the end-to-end tests run. `ms-cli init` creates the same one: keep both equal |
| `docs`                     | What is about all packages. The docs of one package are in its own `docs`             |

The packages build themselves with `@mainset/cli`, so the order matters: cli, toolkit-js, the builders. `pnpm run s:i` does all of it after cloning.

## Commands

```bash
pnpm run s:i                              # install and build, in the right order
pnpm --filter @mainset/cli build          # build one package
pnpm run lint                             # ESLint, Stylelint
pnpm test                                 # unit and integration tests
pnpm test packages/cli                    # those of one folder
pnpm --filter @mainset/cli test:e2e       # end-to-end, alone: it edits apps/example-react
```

- Node 26.15.1 or later (`engines`).
- Integration tests run the built `dist`: build the package first.
- In the root there is no `ms-cli` command. `npx ms-cli` would download another package of that name.

## Conventions

- ES modules in `.mts`, imported as `.mjs`. `*.fragment.mts`: a part of a config; `*.chunk.mts`: values or functions of one topic; `*.generator.mts`: makes a config when called.
- Constants of a config are named `TOPIC__WHAT_IT_IS`.
- A comment says why, not what: `// NOTE:`, `// !IMPORTANT:`, with names of code in `{braces}`. When you change the reason, change the comment.
- Tests are in `__tests__`, integration tests in `__tests__/integration`, end-to-end tests in `e2e`. They import from `@mainset/cli/test`.
- Commit messages: [Conventional Commits](packages/dev-stack-fe/docs/commits.md), with the package as the scope.

## Docs

- Written for someone who has just installed the package. A change of behaviour changes the page in the same commit.
- `scripts/__tests__/docs.test.mts` fails when a link or an anchor is broken, or when a command's option or an export is not mentioned.
- The table in a package's README is its menu on the website: every page is in it, in reading order.

## What must not break

Projects depend on these without importing them:

- `@mainset/cli`: `dist/esm/services/ssr-server/ssr-server.mjs --ssrServerConfig <path>`, started directly in some containers; the environment variable `MS_CLI__TEST_KIND`.
- A build of an SSR app: `dist/private/ssr-server.config.mjs`, `dist/public/server.html`.
- A Module Federation remote: `remoteEntry.js`, `ssr-remoteEntry.js`, `ssr-stylesheets.json`, `ssr-scripts.json`.
- `generateEnvBasedWebpackConfig` returns `[ssrServer, webapp]` in SSR mode. `lib` of a generated Rslib config is always set.
- Without a `.browserslistrc`, the output for browsers stays the same.
- Every name in `exports` and every exported name.

The packages are released apart from each other. `@mainset/cli` and `@mainset/bundler-webpack` also talk through environment variables and files: each has to work with an older version of the other.

## Release

1. Raise `version` in the package, and the ranges that name it: `peerDependencies` of the other packages, and `packages/cli/src/commands/init/templates/application/package.json` (a test compares it).
2. Merge to `main`.
3. Run the workflow "Publish selected package" for each package, in this order: toolkit-js, dev-stack-fe, cli, builder-rslib, bundler-webpack.
