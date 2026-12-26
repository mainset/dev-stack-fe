# `ms-cli lint`

Lints JavaScript and TypeScript with ESLint, and SCSS with Stylelint: the whole project, or only what changed.

```bash
ms-cli lint                        # both linters, everything
ms-cli lint --fix                  # and fix what can be fixed
ms-cli lint --exec js              # ESLint only
ms-cli lint --changed              # only the files you haven't committed yet
ms-cli lint --changed origin/main  # only the files your branch changed
```

| Option              | Type                 | Default | Meaning                                                                                           |
| ------------------- | -------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| `-e, --exec <type>` | `js` or `css`        | both    | Run ESLint (`js`) or Stylelint (`css`) only                                                       |
| `--fix`             | flag                 | off     | Fix the problems the linters can fix                                                              |
| `--changed [base]`  | a branch or a commit | off     | Lint only changed files: not committed yet and, with a base, everything since your branch left it |

Both linters run even when the first one finds problems, so one run shows them all. The command fails if either does. A project without SCSS files passes.

It lints the current folder and everything below it.

## Settings

`eslint` and `stylelint` are the project's own `devDependencies`, each with a config in the project. `npx @mainset/cli init --mode config` installs them and writes both files:

```js
// eslint.config.mjs
import {
  defineConfig,
  eslintMainsetConfig,
} from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  ...eslintMainsetConfig,
  // the project's own rules
]);
```

```js
// stylelint.config.mjs
import mainsetStylelintConfig from '@mainset/dev-stack-fe/stylelint';

export default {
  ...mainsetStylelintConfig,
};
```

The rules, and how to change them: [ESLint](../../dev-stack-fe/docs/eslint.md), [Stylelint](../../dev-stack-fe/docs/stylelint.md). ESLint runs Prettier too, with the project's `prettier.config.mjs`, so `--fix` also formats the code. `init` writes that file as well: without it, Prettier's own defaults apply, such as double quotes.

## Only the changed files

`--changed` asks Git. It still lints everything when:

- a config of ESLint, Stylelint or Prettier changed, or `.editorconfig`
- a `package.json` or the lockfile changed
- so many files changed that their names don't fit into one command

The shared rules look at one file at a time, so an unchanged file can't get a new problem. That is not true of rules that need types or follow imports. A project that adds those should lint everything.

## Recipes

### In CI, only what the pull request changed

```yaml
# .github/workflows/lint.yml
name: Lint
on: pull_request

jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v7
        with:
          node-version: 26
      - run: npm ci
      - run: npx @mainset/cli lint --changed origin/${{ github.base_ref }}
```

`fetch-depth: 0` is needed: a checkout has only the last commit otherwise.

### Lint without ms-cli

The configs are ordinary ones. Editors find them by themselves, and so do `npx eslint .` and `npx stylelint "**/*.scss"`.

## Common mistakes

| You see                                                      | Why                                                           | What to do                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `"eslint" is not installed`                                  | The linters don't come with the CLI                           | `npx @mainset/cli init --mode config`, or install `eslint` and `stylelint` |
| `No configuration provided for …`, or ESLint finds no config | The project has no config file                                | Add the files of [Settings](#settings)                                     |
| `"--changed": Git doesn't know "…"`                          | The branch is not fetched, or a file name follows `--changed` | Fetch it. The word after `--changed` is always the base                    |
| `Linting everything: …`                                      | See [Only the changed files](#only-the-changed-files)         | Nothing: it is on purpose                                                  |
