import type { ViteUserConfig } from 'vitest/config';
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

import { testFilesVitePlugin } from './test-files.vite-plugin.mjs';
import {
  IGNORED_FOLDERS_GLOBS,
  INTEGRATION_TEST_FILES_GLOB,
  TEST_FILES_GLOB,
} from './test-kind.mjs';

// NOTE: from `ms-cli test --exec <kind>`. An environment variable, not a path
// filter on the command line: Vitest joins filters with "or", so a kind and a
// file name together would run more than either.
const testKind = process.env.MS_CLI__TEST_KIND;

const vitestMainsetConfig: ViteUserConfig = defineConfig({
  plugins: [testFilesVitePlugin()],
  test: {
    // NOTE: class names as written in the CSS, for tests to look for
    css: { modules: { classNameStrategy: 'non-scoped' } },
    include: [
      testKind === 'integration'
        ? INTEGRATION_TEST_FILES_GLOB
        : TEST_FILES_GLOB,
    ],
    exclude: [
      ...IGNORED_FOLDERS_GLOBS,
      ...(testKind === 'unit' ? [INTEGRATION_TEST_FILES_GLOB] : []),
    ],
    // NOTE: with `ms-cli test --changed`, a change in one of these runs every
    // test. Vitest's own list has {package.json} and its config.
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      '**/{pnpm-lock.yaml,package-lock.json,yarn.lock}/**',
    ],
    coverage: {
      provider: 'v8',
      // NOTE: with {include}, a file no test loads is in the report too, at 0%
      include: ['**/src/**/*.{js,mjs,jsx,ts,mts,tsx}'],
      exclude: [
        ...IGNORED_FOLDERS_GLOBS,
        '**/__tests__/**',
        '**/@types/**',
        '**/*.d.{ts,mts}',
      ],
      reporter: ['text', 'html', 'lcovonly'],
      reportsDirectory: './coverage',
    },
  },
});

export { defineConfig, mergeConfig, vitestMainsetConfig };

// NOTE: the default export is used to point config file in {mainset-cli}
export default vitestMainsetConfig;
