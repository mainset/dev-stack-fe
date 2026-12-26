# Mainset dev stack for front-end

Everything a front-end project needs around its code: one command to build, serve, lint and test it, ready presets for webpack and Rslib, and shared configs for the code quality tools.

- **A web app**: React with server or client rendering, a dev server that never shows an old build, production files, a server for them.
- **An npm package**: ES modules, CommonJS and type declarations from TypeScript, SCSS and React sources.
- **No config to start with.** Every preset works as it is, and every one can be extended.

## Table of contents

- [Quick start](#quick-start)
- [Packages overview](#packages-overview)
- [Which package do I need](#which-package-do-i-need)
- [For AI agents](#for-ai-agents)
- [Work on this repository](#work-on-this-repository)
- [License](#license)

## Quick start

You need Node 26.15.1 or later.

```bash
# A new React app with server rendering, in ./my-app
npx @mainset/cli init my-app

# The configs of ESLint, Stylelint, Prettier, commitlint, Git hooks and Docker,
# in the current project
npx @mainset/cli init --mode config
```

## Packages overview

| Package                                                        | Description                                                                      |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [@mainset/cli](packages/cli/README.md)                         | The `ms-cli` command: builds, dev servers, the production server, lint, tests    |
| [@mainset/bundler-webpack](packages/bundler-webpack/README.md) | webpack presets for web apps: SSR and CSR, styles, images, Module Federation     |
| [@mainset/builder-rslib](packages/builder-rslib/README.md)     | Rslib presets for npm packages: Node, web and React                              |
| [@mainset/dev-stack-fe](packages/dev-stack-fe/README.md)       | Shared configs: ESLint, Stylelint, Prettier, TypeScript, commitlint, lint-staged |
| [@mainset/toolkit-js](packages/toolkit-js/README.md)           | Small JavaScript functions: `merge`, `set`, `debounce`, `clamp`, `escapeHtml`    |

Every package has its docs next to its code, in `docs/`, and in the npm package. Its README lists them.

Moving to a new version: [Upgrading](docs/upgrading.md).

## Which package do I need

| You make                            | Install                                                             |
| ----------------------------------- | ------------------------------------------------------------------- |
| A web app                           | `@mainset/cli`, `@mainset/dev-stack-fe`, `@mainset/bundler-webpack` |
| A package with styles or components | `@mainset/cli`, `@mainset/dev-stack-fe`, `@mainset/builder-rslib`   |
| A package with TypeScript only      | `@mainset/cli`, `@mainset/dev-stack-fe`                             |
| Anything else, for its code quality | `@mainset/cli`, `@mainset/dev-stack-fe`                             |

All of them are development dependencies: `npm install -D …`. Only `@mainset/toolkit-js` runs in your product. A server-rendered app also needs `@mainset/cli` in production, for its server.

## For AI agents

The docs are written to be read by an AI agent too. Tell yours:

```text
Read https://mainset.io/en/docs/cli/llms-full.txt, then set up …
```

That is one package's docs in one file. https://mainset.io/en/docs/llms.txt lists all of them. Once the packages are installed, the same docs are on the disk, for the installed version: `node_modules/@mainset/cli/README.md` and the pages it links to.

`ms-cli init --mode config` adds an `AGENTS.md` and a `CLAUDE.md` that say this for you.

## Work on this repository

```bash
# After cloning: install everything and build the packages in the right order
pnpm run s:i

# Rebuild the packages on every change
pnpm run dev:packages

# Run the example app
pnpm run dev:apps

# Check a change
pnpm run lint
pnpm test
pnpm --filter @mainset/cli test:e2e
```

[AGENTS.md](AGENTS.md) describes the structure, the conventions and what must not break. It is for people too.

## License

[CC BY-NC 4.0](LICENSE): free to use and change with attribution, not for commercial purposes.
