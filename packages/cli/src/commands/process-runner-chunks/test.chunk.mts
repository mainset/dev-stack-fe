import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

import {
  findPackagePath,
  resolvePackageBinPath,
  runtimePathById,
} from '../../runtime/index.mjs';
import type { TestKind } from '../../testing/test-kind.mjs';
import {
  IGNORED_FOLDERS_GLOBS,
  INTEGRATION_TEST_FILES_GLOB,
  TEST_FILES_GLOB,
} from '../../testing/test-kind.mjs';
import { runNodeScript } from '../../utils/index.mjs';

const CONFIG_FILE_EXTENSIONS = ['mts', 'ts', 'mjs', 'js'];

const findExistingPath = (paths: string[]) =>
  paths.find((filePath) => fs.existsSync(filePath));

const findConfigInFolder = (folderPath: string, configName: string) =>
  findExistingPath(
    CONFIG_FILE_EXTENSIONS.map((extension) =>
      path.join(folderPath, `${configName}.config.${extension}`),
    ),
  );

const getDefaultConfigPath = (configName: 'vitest' | 'playwright') =>
  fileURLToPath(
    new URL(`../../testing/${configName}.config.mjs`, import.meta.url),
  );

/**
 * The test tool's own JS entry. Unlike the linters, the tools are @mainset/cli's
 * dependencies: they are found from here, not from the project, which under pnpm
 * has no link to them.
 */
function getTestToolEntryPath(
  packageName: 'vitest' | '@playwright/test',
  binName: string,
) {
  const requireFromCLI = createRequire(import.meta.url);

  try {
    return resolvePackageBinPath(
      path.dirname(requireFromCLI.resolve(`${packageName}/package.json`)),
      binName,
    );
  } catch {
    throw new Error(
      `"${packageName}" is not installed. It comes with @mainset/cli as an optional dependency: install again without "--no-optional" / "--omit=optional".`,
    );
  }
}

/**
 * Throws, with the way out, when npm put {vite} where part of Vitest can't find
 * it: under @mainset/cli, with {@vitest/mocker} at the top. It does when Vite
 * doesn't list the {sass-embedded} of @mainset/bundler-webpack as one it works
 * with (it does work with it). Vitest itself only says "Cannot find package".
 */
function assertVitestFindsVite(vitestEntryPath: string) {
  const mockerPath = findPackagePath(
    '@vitest/mocker',
    path.dirname(vitestEntryPath),
  );

  if (mockerPath && !findPackagePath('vite', mockerPath)) {
    throw new Error(
      `the package manager put "vite" where Vitest can't find it. Add "overrides": { "sass-embedded": "^2.2.0" } to the package.json at the root, delete node_modules and the lockfile, and install again.`,
    );
  }
}

/**
 * The project's Vitest config: from the current folder up to the repository's
 * root, so a package is tested with its repository's settings; or the CLI's.
 */
function getVitestConfigPath() {
  let folderPath = runtimePathById.root;

  for (;;) {
    const configPath = findConfigInFolder(folderPath, 'vitest');

    if (configPath) {
      return configPath;
    }

    const isRepositoryRoot = ['pnpm-workspace.yaml', '.git'].some((name) =>
      fs.existsSync(path.join(folderPath, name)),
    );
    const parentFolderPath = path.dirname(folderPath);

    if (isRepositoryRoot || parentFolderPath === folderPath) {
      return getDefaultConfigPath('vitest');
    }

    folderPath = parentFolderPath;
  }
}

function hasVitestTestFiles(testKind?: Exclude<TestKind, 'e2e'>) {
  const integrationTestFiles = fs.globSync(INTEGRATION_TEST_FILES_GLOB, {
    cwd: runtimePathById.root,
    exclude: IGNORED_FOLDERS_GLOBS,
  });

  if (testKind === 'integration') {
    return integrationTestFiles.length > 0;
  }

  const testFiles = fs.globSync(TEST_FILES_GLOB, {
    cwd: runtimePathById.root,
    exclude: IGNORED_FOLDERS_GLOBS,
  });

  return testKind === 'unit'
    ? testFiles.length > integrationTestFiles.length
    : testFiles.length > 0;
}

function execImmediateVitest({
  testKind,
  configPath,
  watch,
  coverage,
  changed,
  runnerArgs,
}: {
  testKind?: Exclude<TestKind, 'e2e'> | undefined;
  configPath?: string | undefined;
  watch: boolean;
  coverage: boolean;
  /** {true}: what isn't committed yet; a branch or a commit: since then */
  changed?: string | true | undefined;
  runnerArgs: string[];
}) {
  console.log(
    `\n🧪 Running ${testKind ?? 'unit and integration'} tests with Vitest ...`,
  );

  // NOTE: checked here, not left to Vitest's {passWithNoTests}: that option also
  // passes a test file whose tests Vitest doesn't find
  if (!hasVitestTestFiles(testKind)) {
    console.log(
      `\nNo ${testKind ? `${testKind} ` : ''}tests in "${runtimePathById.root}" yet.`,
    );

    return true;
  }

  const vitestEntryPath = getTestToolEntryPath('vitest', 'vitest');

  assertVitestFindsVite(vitestEntryPath);

  return runNodeScript(
    vitestEntryPath,
    [
      watch ? 'watch' : 'run',
      // NOTE: before another option: a file filter after a bare {--changed} would
      // be its base
      ...(changed
        ? [changed === true ? '--changed' : `--changed=${changed}`]
        : []),
      '--root',
      runtimePathById.root,
      '--config',
      configPath
        ? path.resolve(runtimePathById.root, configPath)
        : getVitestConfigPath(),
      ...(coverage ? ['--coverage'] : []),
      ...runnerArgs,
    ],
    {
      env: {
        // NOTE: always, whatever the shell has: React's production build has no
        // {act}, which component tests need. "test" is not one of {NodeEnv}:
        // nothing is built or served in it, only the test tools get it.
        NODE_ENV: 'test',
        ...(testKind && { MS_CLI__TEST_KIND: testKind }),
      },
    },
  );
}

function findE2EFolders() {
  const e2eFiles = fs.globSync(['**/e2e/**/*.e2e.{js,mjs,ts,mts}'], {
    cwd: runtimePathById.root,
    exclude: IGNORED_FOLDERS_GLOBS,
  });
  const e2eFolders = e2eFiles.map((filePath) => {
    const segments = filePath.split(path.sep);

    return path.join(
      runtimePathById.root,
      ...segments.slice(0, segments.indexOf('e2e') + 1),
    );
  });

  return [...new Set(e2eFolders)].sort();
}

/** Runs every {e2e} folder, one after another: they start servers on fixed ports. */
function execImmediatePlaywright({
  configPath,
  installBrowsers,
  runnerArgs,
}: {
  configPath?: string | undefined;
  installBrowsers: boolean;
  runnerArgs: string[];
}) {
  const playwrightEntryPath = getTestToolEntryPath(
    '@playwright/test',
    'playwright',
  );

  if (installBrowsers) {
    console.log('\n🌐 Installing the browser for e2e tests ...');

    const isInstalled = runNodeScript(playwrightEntryPath, [
      'install',
      // NOTE: the system libraries need root, which only a CI runner gives
      ...(process.env.CI && process.platform === 'linux'
        ? ['--with-deps']
        : []),
      'chromium',
    ]);

    if (!isInstalled) {
      return false;
    }
  }

  console.log('\n🧪 Running e2e tests with Playwright ...');

  const runs = configPath
    ? [{ configPath: path.resolve(runtimePathById.root, configPath), env: {} }]
    : findE2EFolders().map((folderPath) => ({
        configPath:
          findConfigInFolder(folderPath, 'playwright') ??
          getDefaultConfigPath('playwright'),
        env: { MS_CLI__E2E_FOLDER_PATH: folderPath },
      }));

  if (runs.length === 0) {
    console.log(`\nNo e2e tests in "${runtimePathById.root}" yet.`);
  }

  // NOTE: every folder runs, even after one failed
  return runs
    .map((run) =>
      runNodeScript(
        playwrightEntryPath,
        ['test', '--config', run.configPath, ...runnerArgs],
        { env: run.env },
      ),
    )
    .every(Boolean);
}

export { execImmediatePlaywright, execImmediateVitest };
