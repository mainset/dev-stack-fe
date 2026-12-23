// What the kinds of tests are, for the command (commands/test.mts) and for the
// shared configs: a file's folder decides its kind, nothing else does.

const ALL_TEST_KINDS = ['unit', 'integration', 'e2e'] as const;

type TestKind = (typeof ALL_TEST_KINDS)[number];

const TEST_FILE_EXTENSIONS = '{js,mjs,jsx,ts,mts,tsx}';

const TEST_FILES_GLOB = `**/*.test.${TEST_FILE_EXTENSIONS}`;
const INTEGRATION_TEST_FILES_GLOB = `**/__tests__/integration/**/*.test.${TEST_FILE_EXTENSIONS}`;
const E2E_TEST_FILES_GLOB = '**/*.e2e.{js,mjs,ts,mts}';

// NOTE: never a project's own tests: installed, built or generated
const IGNORED_FOLDERS_GLOBS = [
  '**/node_modules/**',
  '**/dist/**',
  '**/.git/**',
  '**/coverage/**',
];

export {
  ALL_TEST_KINDS,
  E2E_TEST_FILES_GLOB,
  IGNORED_FOLDERS_GLOBS,
  INTEGRATION_TEST_FILES_GLOB,
  TEST_FILES_GLOB,
};
export type { TestKind };
