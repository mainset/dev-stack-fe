import { defineConfig, playwrightMainsetConfig } from '@mainset/cli/playwright';

export default defineConfig(playwrightMainsetConfig, {
  // NOTE: real webpack builds, for the hooks too
  timeout: 300_000,
  // NOTE: every test edits the same page of the same dev server
  workers: 1,
});
