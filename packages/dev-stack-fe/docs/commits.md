# Commits

Checks of the commit message and formatting of the changed files, before each commit and again in CI.

```js
// commitlint.config.mjs
export { default } from '@mainset/dev-stack-fe/commitlint';
```

```js
// lint-staged.config.mjs
export { default } from '@mainset/dev-stack-fe/lint-staged';
```

| Tool        | When              | What it does                                                 | Exports                               |
| ----------- | ----------------- | ------------------------------------------------------------ | ------------------------------------- |
| lint-staged | Before the commit | Formats the staged files with Prettier and stages the result | `mainsetLintStaged` and default       |
| commitlint  | On the message    | Stops the commit when the message has another format         | `mainsetCommitlintConfig` and default |
| Husky       |                   | Makes Git run the two                                        | No config, only files in `.husky`     |

## Turn the hooks on

[`npx @mainset/cli init --mode config`](../../cli/docs/init.md) writes the two configs above and the two hooks. By hand, create the hooks yourself:

```bash
# .husky/pre-commit
lint-staged
```

```bash
# .husky/commit-msg
commitlint --edit "$1"
```

Git doesn't run them until Husky has set them up. The `prepare` script does it, after every `npm install`:

```bash
npm pkg set scripts.prepare="husky || true"
npm run prepare
```

- Run it in the folder with `.git`: in a monorepo, the root.
- `|| true` is for installs without `devDependencies`, as in a Docker image: they run `prepare` too, and fail without Husky.
- To skip the hooks for one commit: `git commit --no-verify`. For a whole environment: `HUSKY=0`.

## What a message looks like

[Conventional Commits](https://www.conventionalcommits.org): a type, a scope if you want one, and what changed.

```text
fix(cart): keep the discount after a reload

The discount was stored only in memory.

Closes #42
```

The types: `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style`, `test`.

These pass:

```text
feat: add a dark theme
fix(cart): keep the discount after a reload
fix(cart, api): keep the discount
feat(api)!: remove the v1 routes
chore(deps): update React to 19
revert: feat: add a dark theme
```

These don't:

| Message                              | What commitlint says                                  | Instead                          |
| ------------------------------------ | ----------------------------------------------------- | -------------------------------- |
| `update stuff`                       | `subject may not be empty`, `type may not be empty`   | `chore: update the dependencies` |
| `feat:add a dark theme`              | The same: there is no space after the colon           | `feat: add a dark theme`         |
| `feature: add a dark theme`          | `type must be one of [build, chore, …]`               | `feat: add a dark theme`         |
| `Feat: add a dark theme`             | `type must be lower-case`                             | `feat: add a dark theme`         |
| `feat: Add a dark theme`             | `subject must not be sentence-case`                   | `feat: add a dark theme`         |
| `docs: README, how to run the tests` | The same: the first word starts with a capital letter | `docs: how to run the tests`     |
| `feat: add a dark theme.`            | `subject may not end with full stop`                  | `feat: add a dark theme`         |

The first line has at most 100 characters, and so has every line below it. A line with only a long link passes. An empty line has to follow the first one: without it you get a warning.

A breaking change has a `!` before the colon, or a last paragraph that starts with `BREAKING CHANGE:`.

Messages that Git writes itself are not checked: merges, `Revert "…"`, `fixup! …`. A version alone, `v1.2.3`, is not checked either.

## Change the rules of messages

The config extends [`@commitlint/config-conventional`](https://github.com/conventional-changelog/commitlint/tree/master/%40commitlint/config-conventional). Your `rules` are added to it:

```js
// commitlint.config.mjs
import { mainsetCommitlintConfig } from '@mainset/dev-stack-fe/commitlint';

export default {
  ...mainsetCommitlintConfig,
  rules: {
    // Only these scopes. A message without a scope still passes
    'scope-enum': [2, 'always', ['web', 'api', 'deps']],
    // `docs: README …` passes
    'subject-case': [0],
  },
};
```

A rule is `[level, 'always' | 'never', value]`. Level `0` is off, `1` a warning, `2` an error.

## Lint before the commit too

The shared lint-staged config has one task, `'*': ['prettier --write --ignore-unknown']`: it formats every staged file and leaves alone what Prettier doesn't know. It doesn't lint, so a commit stays fast. To lint the staged files as well:

```js
// lint-staged.config.mjs
const CODE_FILES = '*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}';

export default {
  // It formats the code too: Prettier is one of the rules
  [CODE_FILES]: ['eslint --fix'],
  '*.scss': ['stylelint --fix', 'prettier --write'],
  [`!(${CODE_FILES}|*.scss)`]: ['prettier --write --ignore-unknown'],
};
```

Don't add a line for some files next to the shared `'*'`: lint-staged runs the lines at the same time, and two tools would write to one file.

When a task fails, the commit stops and lint-staged puts the files back as they were.

## The same checks in CI

Hooks can be skipped, so check again where it counts. For GitHub Actions:

```yaml
# .github/workflows/check.yml
name: Check

on: pull_request

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          # commitlint needs the commits of the branch, not only the last one
          fetch-depth: 0
      - uses: actions/setup-node@v7
        with:
          node-version: 26
          cache: npm
      - run: npm ci
      - run: npx commitlint --from ${{ github.event.pull_request.base.sha }} --to ${{ github.event.pull_request.head.sha }}
      - run: npx prettier --check .
      - run: npx @mainset/cli lint
      - run: npx @mainset/cli source-code --exec check
```

Do you squash pull requests? Then the title of the pull request becomes the message. Check it instead of the commits:

```yaml
- run: echo "$PR_TITLE" | npx commitlint
  env:
    PR_TITLE: ${{ github.event.pull_request.title }}
```

Other useful forms: `npx commitlint --last` for the last commit, `npx commitlint --from origin/main` for a branch on your computer.

## Common mistakes

| You see                                      | Why                                                | What to do                                                            |
| -------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------- |
| A commit with a bad message passes           | The hooks are not turned on, or `HUSKY=0` is set   | `npm run prepare`, then `git config core.hooksPath` prints `.husky/_` |
| `husky - command not found`                  | The tool is not in the project's `devDependencies` | Install `lint-staged` and `@commitlint/cli` in the project itself     |
| `.git can't be found`                        | `husky` ran in a subfolder                         | Add `prepare` to the `package.json` next to `.git`                    |
| `No parser could be inferred` stops a commit | Your own `lint-staged` line lacks a flag           | `prettier --write --ignore-unknown`                                   |
