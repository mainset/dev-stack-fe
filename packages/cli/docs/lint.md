# `ms-cli lint`

```bash
ms-cli lint              # JS / TS with ESLint, then SCSS with Stylelint
ms-cli lint --exec js    # ESLint only
ms-cli lint --exec css   # Stylelint only
ms-cli lint --fix        # and fix what can be fixed

ms-cli lint --changed              # only the files you haven't committed yet
ms-cli lint --changed origin/main  # only the files your branch changed
```

| Option              | Meaning                                                                       |
| ------------------- | ----------------------------------------------------------------------------- |
| `-e, --exec <type>` | `js` or `css`. Default: both                                                  |
| `--fix`             | Fix the problems the linters can fix                                          |
| `--changed [base]`  | Lint only the changed files: not committed yet, or since a branch or a commit |

Both linters run even when the first one finds problems, so one run shows them
all. A project without SCSS files passes.

## Only the changed files

`--changed` asks Git which files changed. It still lints everything when one of
these did, as they change the result for every file:

- a config of ESLint, Stylelint or Prettier, or `.editorconfig`
- a `package.json` or the lockfile

It fails when Git doesn't know the base. A CI checkout usually has only the last
commit, so fetch more first (`fetch-depth` of `actions/checkout`).

The shared rules look at one file at a time, so an unchanged file can't get a new
problem. That's not true of rules that need types or follow imports: a project
that adds those should lint everything.

## Settings

ESLint and Stylelint are the project's own `devDependencies`. Their settings
come from `@mainset/dev-stack-fe`, in `eslint.config.mjs`:

```js
import {
  defineConfig,
  eslintMainsetConfig,
} from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  ...eslintMainsetConfig,
  // the project's own rules
]);
```

`ms-cli init --mode config` creates this file and `stylelint.config.mjs`.
