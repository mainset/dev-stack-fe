# Instructions for AI agents

The build, the servers, lint and tests of this project come from the `@mainset/*` packages. Before you set up or change any of that, read their docs. They are in `node_modules`, for the installed versions: trust them over what you remember.

Start with a package's README. It lists its pages, in `docs/` next to it. Read the pages for your task.

| Task                                                                             | Read                                              |
| -------------------------------------------------------------------------------- | ------------------------------------------------- |
| `ms-cli` commands, server rendering, proxy, environment variables, Docker, tests | `node_modules/@mainset/cli/README.md`             |
| A web app: webpack, styles, images, browsers, Module Federation                  | `node_modules/@mainset/bundler-webpack/README.md` |
| An npm package: formats, types, styles                                           | `node_modules/@mainset/builder-rslib/README.md`   |
| ESLint, Stylelint, Prettier, TypeScript, commit messages                         | `node_modules/@mainset/dev-stack-fe/README.md`    |

A package that is not in `node_modules` is not used here. The same docs, for the latest versions: https://mainset.io/en/docs/llms.txt

## Rules

- The presets work with no config file. Add one only to change something, and extend the preset: don't copy it.
- Run the project's own scripts (`package.json`). In them the command is `ms-cli`; in a terminal it is `npx @mainset/cli`. Never `npx ms-cli`: where `@mainset/cli` is not installed, that downloads another package.
- Values built into the browser's code are public. Secrets stay in the server's environment, and out of Git.
- Commit messages follow Conventional Commits: `fix(cart): keep the coupon after a reload`.

## Check your work

```bash
npx @mainset/cli lint                      # ESLint and Stylelint
npx @mainset/cli source-code --exec check  # types
npx @mainset/cli test                      # unit and integration tests
```
