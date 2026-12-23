import type { PlaywrightTestConfig } from '@playwright/test';
import { defineConfig } from '@playwright/test';
import path from 'path';

import { E2E_TEST_FILES_GLOB } from './test-kind.mjs';

const e2eFolderPath = process.env.MS_CLI__E2E_FOLDER_PATH;

const playwrightMainsetConfig: PlaywrightTestConfig = defineConfig({
  testMatch: E2E_TEST_FILES_GLOB,
  // NOTE: a forgotten {test.only} would skip every other test in CI
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    // NOTE: where the product runs: tests use relative URLs only, so the same
    // ones run against a local, a staging or a production address
    ...(process.env.E2E_BASE_URL && { baseURL: process.env.E2E_BASE_URL }),
    trace: 'retain-on-failure',
  },
});

export { defineConfig, playwrightMainsetConfig };

// NOTE: the default export is used by {mainset-cli} for an {e2e} folder without
// a config of its own. Playwright resolves paths from the config's folder, so
// this one, inside @mainset/cli, needs to be told where the tests are.
export default e2eFolderPath
  ? defineConfig(playwrightMainsetConfig, {
      testDir: e2eFolderPath,
      outputDir: path.join(e2eFolderPath, 'test-results'),
      reporter: [
        ['list'],
        [
          'html',
          {
            open: 'never',
            outputFolder: path.join(e2eFolderPath, 'playwright-report'),
          },
        ],
      ],
    })
  : playwrightMainsetConfig;
