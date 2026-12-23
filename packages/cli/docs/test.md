# `ms-cli test`

```bash
ms-cli test                      # unit + integration tests
ms-cli test --exec unit          # fast, needs nothing running
ms-cli test --exec integration   # a whole service, e.g. an API with its Postgres
ms-cli test --exec e2e           # a running product, from outside

ms-cli test --watch              # again on every change
ms-cli test --coverage           # and which lines the tests cover
ms-cli test sessions             # only the files with "sessions" in their path
ms-cli test -t "signs in"        # only the tests with that name

ms-cli test --changed              # only the tests of the files you haven't committed yet
ms-cli test --changed origin/main  # only the tests of the files your branch changed
```

Run it in a package to test that package, or in the repository's root to test
all of them at once, with one coverage report.

| Option                | Meaning                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------- |
| `-e, --exec <type>`   | `unit`, `integration` or `e2e`. Default: unit and integration                                               |
| `-w, --watch`         | Run again on every change. Not for e2e                                                                      |
| `--coverage`          | Write the coverage report. Not for e2e                                                                      |
| `--changed [base]`    | Run only the tests of changed files: not committed yet, or since a branch or a commit. Not for e2e          |
| `-c, --config <path>` | Use this config file                                                                                        |
| `--install-browsers`  | Download the browser first. Only with `--exec e2e`                                                          |
| anything else         | Given to [Vitest](https://vitest.dev/guide/cli) or [Playwright](https://playwright.dev/docs/test-cli) as is |

## The three kinds of tests

**The folder decides the kind.** Front-end and API tests are not told apart: the
same command, runner and coverage report serve both.

| Kind          | Where                   | Runs with  | Needs                                        |
| ------------- | ----------------------- | ---------- | -------------------------------------------- |
| `unit`        | any `__tests__` folder  | Vitest     | nothing                                      |
| `integration` | `__tests__/integration` | Vitest     | what the service itself needs, e.g. Postgres |
| `e2e`         | `e2e`, next to `src`    | Playwright | the running product, a browser for UI tests  |

```
src/domain/passwords.ts
src/domain/__tests__/passwords.test.ts         unit: next to the code it tests
src/__tests__/integration/sessions.test.ts     integration
src/__tests__/helpers/test-service.ts          helpers: any name without `.test.`
e2e/playwright.config.mts                       e2e
e2e/sign-in.e2e.ts
```

A `*.test.*` file outside a `__tests__` folder fails the run, so none is
forgotten and none ends up in a package or an image.

## Writing a test

```ts
import { describe, expect, it } from '@mainset/cli/test';

import { add } from '../add';

describe('add', () => {
  it('adds two numbers', () => {
    expect(add(1, 2)).toBe(3);
  });
});
```

`@mainset/cli/test` is [Vitest's API](https://vitest.dev/api/), so there is
nothing else to install.

**Mocks.** Import `vi` from the same place:

```ts
import { expect, it, vi } from '@mainset/cli/test';

vi.mock('../clock', () => ({ now: () => 0 }));
```

**Components.** Tests run in Node. A test that needs `document` asks for it in
its first line:

```tsx
// @vitest-environment jsdom
```

CSS modules work, and class names are the ones in the SCSS file. Modules that
only webpack can load, like the remotes of Module Federation, need a `vi.mock`.

## Coverage

`ms-cli test --coverage` prints a summary and writes `coverage/index.html`. Open
it in a browser: every folder and file with its share of covered lines, and in
each file the lines no test runs. Files no test loads are listed too, at 0%.

The report is written when all tests pass. `coverage` belongs in `.gitignore`.

## Changing the settings

No config is needed. To change something, add a `vitest.config.mts` that extends
the shared one:

```ts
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

The CLI looks for it in the current folder, then in each parent up to the
repository's root. One file in the root sets up every package.

## Only the tests of changed files

`--changed` follows the imports: it runs every test that loads a changed file,
also through another package of the repository. A test can't be found this way
when it uses the file without importing it: an SQL script, a fixture it reads, a
program it starts. So:

- Every test runs after a change in a `package.json`, the lockfile or the Vitest
  config. A project adds its own files to that list in its `vitest.config.mts`,
  e.g. `forceRerunTriggers: ['**/deploy/postgres/**']` under `test`.
- Run everything on `main`, and `--changed` on pull requests.

It fails when Git doesn't know the base. A CI checkout usually has only the last
commit, so fetch more first (`fetch-depth` of `actions/checkout`).

To test whole packages instead, with those that use them:
`pnpm --filter "...[origin/main]" test`.

## e2e tests

An e2e test uses the product as its users do: in a browser, or through its API.
It never imports the product's code, only `@mainset/cli/e2e`
([Playwright's API](https://playwright.dev/docs/writing-tests)):

```ts
import { expect, test } from '@mainset/cli/e2e';

test('shows the page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
```

`e2e/playwright.config.mts` says how to start the product when no address is
given:

```ts
import { defineConfig, playwrightMainsetConfig } from '@mainset/cli/playwright';

const LOCAL_URL = 'http://localhost:3001';

export default defineConfig(
  playwrightMainsetConfig,
  process.env.E2E_BASE_URL
    ? {}
    : {
        use: { baseURL: LOCAL_URL },
        webServer: {
          command: 'pnpm run build && pnpm run serve',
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

On Linux, WSL included, the browser also needs system libraries. Once per
machine, `npx playwright install-deps chromium` installs them (it asks for your
password). In CI, `--install-browsers` does it.

From the repository's root it runs every `e2e` folder, one after another. A
failed test leaves its trace in `e2e/test-results`, and the report is in
`e2e/playwright-report`.

### Moving the e2e tests to their own repository

Nothing in the folder depends on the code next to it, so:

1. Copy the `e2e` folder to the new repository.
2. Run `pnpm add -D @mainset/cli` there.
3. Remove `webServer` from the config, and set `E2E_BASE_URL`.

## Moving from `node:test`

Vitest can't see the tests of Node's own runner, so a file that imports
`node:test` fails the run. Usually only the import changes, and `node:assert`
keeps working:

```ts
import { after, before, describe, it } from 'node:test';
```

becomes

```ts
import {
  afterAll as after,
  beforeAll as before,
  describe,
  it,
} from '@mainset/cli/test';
```

Two things differ:

- A test fails after 5 seconds, a hook after 10. Set `testTimeout` and
  `hookTimeout` for slower ones.
- `skip` is `true` or `false`, not a reason.
