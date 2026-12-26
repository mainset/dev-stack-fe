# @mainset/dev-stack-fe

Shared configs of ESLint, Stylelint, Prettier, TypeScript, commitlint and lint-staged for web apps, packages and Node services.

Each config works as it is, and each one can be extended. The plugins the configs use come with the package. The tools themselves are peers: your project installs them.

## Install

```bash
npm install -D @mainset/dev-stack-fe @mainset/cli @commitlint/cli cross-env eslint husky lint-staged prettier stylelint
```

`@mainset/cli` is optional. It adds the `ms-cli` command, which runs the linters and TypeScript with these configs.

## Quick start

One command writes the config files and offers to install everything above:

```bash
npx @mainset/cli init --mode config
```

> [!WARNING]
> It overwrites config files of the same name. Add `--keep-existing` to keep yours. All options: [`ms-cli init`](../cli/docs/init.md).

Two things are left to you:

1. Turn the Git hooks on: `npm pkg set scripts.prepare="husky || true" && npm run prepare`. See [Commits](./docs/commits.md#turn-the-hooks-on).
2. Add a `tsconfig.json`, as below. See [TypeScript](./docs/typescript.md).

### By hand

Install the packages, then add the files for the tools you use. Each config is one line:

```js
// eslint.config.mjs
export { default } from '@mainset/dev-stack-fe/eslint';
```

```js
// stylelint.config.mjs
export { default } from '@mainset/dev-stack-fe/stylelint';
```

```js
// prettier.config.mjs
export { default } from '@mainset/dev-stack-fe/prettier';
```

```js
// commitlint.config.mjs
export { default } from '@mainset/dev-stack-fe/commitlint';
```

```js
// lint-staged.config.mjs
export { default } from '@mainset/dev-stack-fe/lint-staged';
```

```json
// tsconfig.json of a web app. Other kinds of project: docs/typescript.md
{
  "extends": [
    "@mainset/dev-stack-fe/tsconfig--bundler",
    "@mainset/dev-stack-fe/tschunk--react"
  ],
  "compilerOptions": { "noEmit": true },
  "include": ["src", "config"]
}
```

Then the scripts, in `package.json`:

```json
{
  "type": "module",
  "scripts": {
    "prepare": "husky || true",
    "lint": "ms-cli lint",
    "format": "prettier --write .",
    "check:types": "ms-cli source-code --exec check"
  }
}
```

## Documentation

| Page                               | What is in it                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| [ESLint](./docs/eslint.md)         | The rules and where they come from, Node code, monorepos, code without React    |
| [Stylelint](./docs/stylelint.md)   | The rules for SCSS, class names, CSS Modules, colors                            |
| [Prettier](./docs/prettier.md)     | The code style, the order of imports, editors, ignored files                    |
| [TypeScript](./docs/typescript.md) | Which tsconfig to extend for a web app, a library, a Node service or a monorepo |
| [Commits](./docs/commits.md)       | Commit messages, what runs before a commit, Git hooks, the same checks in CI    |

To run the linters: [`ms-cli lint`](../cli/docs/lint.md). To compile or check types: [`ms-cli source-code`](../cli/docs/source-code.md).

For an AI agent, all of it in one file: https://mainset.io/en/docs/dev-stack-fe/llms-full.txt

## Requirements

- Node 26.15.1 or later.
- The peers, for the configs you use:

| Package           | Version             | For                                                     |
| ----------------- | ------------------- | ------------------------------------------------------- |
| `eslint`          | `>=10.17.0 <11.0.0` | `@mainset/dev-stack-fe/eslint`                          |
| `stylelint`       | `>=18.2.0 <19.0.0`  | `@mainset/dev-stack-fe/stylelint`                       |
| `prettier`        | `>=3.10.3 <4.0.0`   | `@mainset/dev-stack-fe/prettier`, and the ESLint config |
| `@commitlint/cli` | `>=21.3.0 <22.0.0`  | `@mainset/dev-stack-fe/commitlint`                      |
| `lint-staged`     | `>=17.7.0 <18.0.0`  | `@mainset/dev-stack-fe/lint-staged`                     |
| `husky`           | `>=9.1.7 <10.0.0`   | The Git hooks                                           |
| `cross-env`       | `>=10.1.0 <11.0.0`  | `NODE_ENV=…` in scripts, on every system                |

`eslint-plugin-react`, which comes with this package, doesn't list ESLint 10 yet, so npm and pnpm print a warning about it. Its rules work: the config adapts them.

List the peers in your own `package.json`. Only a project's direct dependencies are sure to get their commands into `node_modules/.bin`, where scripts, Git hooks and editors look for them.

## License

[CC BY-NC 4.0](./LICENSE): free to use and change with attribution, not for commercial purposes.
