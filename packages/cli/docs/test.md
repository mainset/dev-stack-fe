# `ms-cli test`

Runs unit, integration and e2e tests, with a coverage report and nothing to configure.

```bash
ms-cli test                        # unit and integration tests
ms-cli test --exec unit            # one kind only
ms-cli test --exec e2e             # a running product, from outside
ms-cli test --watch                # again on every change
ms-cli test sessions               # only the files with "sessions" in their path
ms-cli test -t "signs in"          # only the tests with that name
ms-cli test --changed origin/main  # only the tests of the files your branch changed
```

Run it in a package to test that package, or in the root of a repository to test all of them at once, with one coverage report.

| Option                | Type                           | Default                   | Meaning                                                                                                                                                   |
| --------------------- | ------------------------------ | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[runnerArgs...]`     | text                           | none                      | Parts of file paths, and any other option: given to [Vitest](https://vitest.dev/guide/cli) or [Playwright](https://playwright.dev/docs/test-cli) as it is |
| `-e, --exec <type>`   | `unit`, `integration` or `e2e` | unit and integration      | The kind of tests to run                                                                                                                                  |
| `-c, --config <path>` | path                           | see [Settings](#settings) | Use this config file                                                                                                                                      |
| `-w, --watch`         | flag                           | off                       | Run again on every change. Not for e2e                                                                                                                    |
| `--coverage`          | flag                           | off                       | Write the coverage report. Not for e2e                                                                                                                    |
| `--changed [base]`    | a branch or a commit           | off                       | Only the tests of changed files: not committed yet and, with a base, everything since your branch left it. Not for e2e                                    |
| `--install-browsers`  | flag                           | off                       | Download the browser first. Only with `--exec e2e`                                                                                                        |

## The three kinds of tests

**The folder decides the kind.** Front-end and API tests are not told apart: the same command, runner and coverage report serve both.

| Kind          | Where                   | File name                        | Runs with  | Needs                                       |
| ------------- | ----------------------- | -------------------------------- | ---------- | ------------------------------------------- |
| `unit`        | any `__tests__` folder  | `*.test.{js,mjs,jsx,ts,mts,tsx}` | Vitest     | nothing                                     |
| `integration` | `__tests__/integration` | the same                         | Vitest     | what the code itself needs, e.g. a database |
| `e2e`         | `e2e`, next to `src`    | `*.e2e.{js,mjs,ts,mts}`          | Playwright | the running product                         |

```
src/domain/passwords.ts
src/domain/__tests__/passwords.test.ts         unit: next to the code it tests
src/__tests__/integration/sessions.test.ts     integration
src/__tests__/helpers/test-service.ts          a helper: any name without `.test.`
e2e/playwright.config.mts                      e2e
e2e/sign-in.e2e.ts
```

A `*.test.*` file outside a `__tests__` folder fails the run, so none is forgotten and none ends up in a package. Files in `node_modules`, `dist` and `coverage` are not tests. A project without tests passes.

## Write a test

```ts
// src/__tests__/add.test.ts
import { describe, expect, it } from '@mainset/cli/test';

import { add } from '../add';

describe('add', () => {
  it('adds two numbers', () => {
    expect(add(1, 2)).toBe(3);
  });
});
```

`@mainset/cli/test` is [Vitest's API](https://vitest.dev/api/), so there is nothing else to install.

### Mocks

```ts
// src/__tests__/greeting.test.ts
import { expect, it, vi } from '@mainset/cli/test';

import { greeting } from '../greeting';

vi.mock('../clock', () => ({ hour: () => 9 }));

it('says good morning', () => {
  expect(greeting()).toBe('Good morning');
});
```

Import `vi` from `@mainset/cli/test`. A mock applies before the imports, wherever you write it.

### Components

Tests run in Node. A test that needs `document` asks for it in its first line:

```ts
// @vitest-environment jsdom
import { expect, it } from '@mainset/cli/test';

it('has a document', () => {
  document.body.innerHTML = '<p>Hello</p>';

  expect(document.querySelector('p')?.textContent).toBe('Hello');
});
```

A React component, with `npm install -D @testing-library/react @testing-library/dom`:

```tsx
// src/__tests__/counter.test.tsx
// @vitest-environment jsdom
import { afterEach, expect, it } from '@mainset/cli/test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { Counter } from '../counter';

afterEach(cleanup);

it('counts the clicks', () => {
  render(<Counter />);
  fireEvent.click(screen.getByRole('button'));

  expect(screen.getByRole('button').textContent).toBe('1');
});
```

What your code imports or reads, and what a test gets for it:

| In the code                                                                                        | In a test                                                                                                        |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `styles.card` of a CSS module                                                                      | `'card'`. Every name gives itself, in the stylesheet or not: a typo passes, and `styles.isOpen` is not `is-open` |
| Any other stylesheet                                                                               | Nothing happens                                                                                                  |
| An image                                                                                           | A URL. `*.source.svg` gives its markup                                                                           |
| A constant of [`BuildConstantsPlugin`](../../bundler-webpack/docs/plugins.md#buildconstantsplugin) | An error, until the test sets it: `vi.stubGlobal('APP_VERSION', '1.0.0')`                                        |
| A module only webpack can load, such as a remote of Module Federation                              | An error: replace it with `vi.mock`                                                                              |

## Coverage

`ms-cli test --coverage` prints a summary and writes `coverage/index.html`. Open it in a browser: every folder and file with its share of covered lines, and in each file the lines no test runs. Files no test loads are listed too, at 0%. `coverage/lcov.info` is for other tools.

The report is written when all tests pass. Add `coverage` to `.gitignore`.

## Settings

No config is needed. To change something, add a config that extends the shared one:

```ts
// vitest.config.mts
import {
  defineConfig,
  mergeConfig,
  vitestMainsetConfig,
} from '@mainset/cli/vitest';

export default mergeConfig(
  vitestMainsetConfig,
  defineConfig({ test: { testTimeout: 30_000 } }),
);
```

The CLI looks for `vitest.config.mts`, `.ts`, `.mjs` or `.js` in the current folder, then in each one above it, up to the repository's root (the folder with `.git` or `pnpm-workspace.yaml`). So one file in the root sets up every package.

What `vitestMainsetConfig` sets:

| Setting              | Value                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `include`, `exclude` | The files of [the three kinds](#the-three-kinds-of-tests), by `--exec`                                                      |
| `css.modules`        | Class names as they are in the file                                                                                         |
| `forceRerunTriggers` | Vitest's own list, and the lockfile                                                                                         |
| `coverage`           | Provider `v8`; files in `src`, without tests and types; reports `text`, `html` and `lcovonly`, in `./coverage`              |
| a plugin             | Lets `vi.mock` work with `@mainset/cli/test`, reads CSS modules, refuses tests outside `__tests__` and tests of `node:test` |

## Only the tests of changed files

`--changed` follows the imports: it runs every test that loads a changed file, also through another package of the repository. It can't find a test that uses the file without importing it: an SQL script, a fixture it reads, a program it starts. So:

- Every test runs after a change in a `package.json`, the lockfile or the Vitest config. Add your own files to that list with `forceRerunTriggers: ['**/deploy/postgres/**']` under `test`.
- Use `--changed` on pull requests, and run everything on `main`.

A CI checkout usually has only the last commit, and the base is then unknown. Fetch more: [`fetch-depth: 0`](./lint.md#in-ci-only-what-the-pull-request-changed).

## e2e tests

An e2e test uses the product as its users do: in a browser, or through its API. It never imports the product's code, only `@mainset/cli/e2e`, which is [Playwright's API](https://playwright.dev/docs/writing-tests):

```ts
// e2e/page.e2e.ts
import { expect, test } from '@mainset/cli/e2e';

test('shows the page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
```

The config says how to start the product when no address is given:

```ts
// e2e/playwright.config.mts
import { defineConfig, playwrightMainsetConfig } from '@mainset/cli/playwright';

const LOCAL_URL = 'http://localhost:3000';

export default defineConfig(
  playwrightMainsetConfig,
  process.env.E2E_BASE_URL
    ? {}
    : {
        use: { baseURL: LOCAL_URL },
        webServer: {
          command: 'npm run build && npm run serve',
          cwd: '..',
          url: LOCAL_URL,
          reuseExistingServer: true,
        },
      },
);
```

```bash
ms-cli test --exec e2e --install-browsers                       # the first time
ms-cli test --exec e2e                                          # starts the product
E2E_BASE_URL=https://staging.example.com ms-cli test --exec e2e # tests that address
```

The browser is Chromium. On Linux, WSL included, it also needs system libraries: `npx playwright install-deps chromium` installs them, once per machine. In CI (where `CI` is set) `--install-browsers` does it.

What `playwrightMainsetConfig` sets:

| Setting       | Value                                                                 |
| ------------- | --------------------------------------------------------------------- |
| `testMatch`   | `**/*.e2e.{js,mjs,ts,mts}`                                            |
| `use.baseURL` | `E2E_BASE_URL`, if it is set                                          |
| `use.trace`   | `retain-on-failure`: a failed test leaves its trace in `test-results` |
| `reporter`    | A list in the terminal, and a page in `playwright-report`             |
| `forbidOnly`  | In CI: a forgotten `test.only` fails the run                          |

`test-results` and `playwright-report` are written next to `package.json`, or into `e2e` when it has no config: ignore both names in `.gitignore`.

Without a config in the `e2e` folder, these settings are used as they are. In the root of a repository every `e2e` folder runs, one after another. With `--config`, only that config runs.

### Move the e2e tests to their own repository

Nothing in the folder depends on the code next to it:

1. Copy the `e2e` folder to the new repository.
2. Run `npm install -D @mainset/cli` there.
3. Remove `webServer` from the config, and set `E2E_BASE_URL`.

## Move from node:test

Vitest can't see the tests of Node's own runner, so a file that imports `node:test` fails the run. Usually only the import changes, and `node:assert` keeps working:

```ts
import {
  afterAll as after,
  beforeAll as before,
  describe,
  it,
} from '@mainset/cli/test';
```

Two things differ:

- A test fails after 5 seconds, a hook after 10. Set `testTimeout` and `hookTimeout` for slower ones.
- `skip` is `true` or `false`, not a reason.

## Common mistakes

| You see                                                      | Why                                                                | What to do                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `git diff … failed` or an unknown revision, with `--changed` | The word after `--changed` is taken as the base, a file filter too | Put the filter first: `ms-cli test sessions --changed`              |
| `is outside a "__tests__" folder`                            | A `*.test.*` file next to the code                                 | Move it into a `__tests__` folder                                   |
| `imports "node:test", whose results Vitest can't see`        | A test for Node's runner                                           | [Change the import](#move-from-nodetest)                            |
| `--watch, --coverage and --changed are not for e2e tests`    | They are Vitest's                                                  | Leave them out. Playwright has `--ui`                               |
| `"vitest" is not installed`                                  | Installed with `--omit=optional` or `--no-optional`                | Install again without it                                            |
| `the package manager put "vite" where Vitest can't find it`  | npm's choice of folders                                            | [Add the override](./troubleshooting.md#npm-hides-vite-from-vitest) |
