import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { stdin as input, stdout as output } from 'node:process';
import * as readline from 'node:readline/promises';

import { consoleColorize } from '../../utils/index.mjs';
import {
  PACKAGE_MANAGERS,
  type PackageManager,
  detectPackageManager,
  isPackageManager,
} from './package-manager.mjs';

// NOTE: the tools @mainset/dev-stack-fe's configs are for — its
// peerDependencies. They're the project's own (not dev-stack-fe's
// dependencies) because only a project's direct dependencies get their
// commands in node_modules/.bin, for its scripts and git hooks, and editors
// load them from the project. The plugins the configs use come with
// dev-stack-fe.
const CONFIG_PACKAGES = [
  '@mainset/dev-stack-fe',
  '@mainset/cli',
  '@commitlint/cli',
  'cross-env',
  'eslint',
  'husky',
  'lint-staged',
  'prettier',
  'stylelint',
];

const getInstallArgs = (packageManager: PackageManager, targetPath: string) => [
  packageManager === 'npm' ? 'install' : 'add',
  '-D',
  // NOTE: in a workspace's root, pnpm adds a dependency only when told it is
  // meant to be there
  ...(packageManager === 'pnpm' &&
  fs.existsSync(path.join(targetPath, 'pnpm-workspace.yaml'))
    ? ['-w']
    : []),
  ...CONFIG_PACKAGES,
];

async function askPackageManager(
  rl: readline.Interface,
  defaultPackageManager: PackageManager,
): Promise<PackageManager> {
  const answer = (
    await rl.question(
      `Which package manager do you use? (${PACKAGE_MANAGERS.join('/')}) [${defaultPackageManager}]: `,
    )
  )
    .trim()
    .toLowerCase();

  if (!answer) {
    return defaultPackageManager;
  }

  // NOTE: asked again, never run: the answer becomes a command
  return isPackageManager(answer)
    ? answer
    : askPackageManager(rl, defaultPackageManager);
}

interface InstallOptions {
  /** `--no-install`: false. */
  install: boolean;
  /** `--yes`: asks nothing. */
  yes: boolean;
  packageManager?: PackageManager;
}

/** Asks what the options don't say. {null}: don't install. */
async function askWhatToInstallWith(
  { packageManager }: InstallOptions,
  detectedPackageManager: PackageManager,
): Promise<PackageManager | null> {
  const rl = readline.createInterface({ input, output });

  try {
    const answer = await rl.question(
      'Do you want to install development dependencies (@mainset/dev-stack-fe etc.)? (Y/n) ',
    );

    if (answer.trim().toLowerCase() === 'n') {
      return null;
    }

    return (
      packageManager ?? (await askPackageManager(rl, detectedPackageManager))
    );
  } finally {
    rl.close();
  }
}

const printInstallCommand = (
  packageManager: PackageManager,
  targetPath: string,
) => {
  console.log(
    `Install what the configuration needs:\n\n  ${[packageManager, ...getInstallArgs(packageManager, targetPath)].join(' ')}\n`,
  );
};

/** Installs the tools the configuration files are for, or says how to. */
async function installConfigPackages(
  targetPath: string,
  options: InstallOptions,
) {
  const knownPackageManager =
    options.packageManager ?? detectPackageManager(targetPath);

  // NOTE: without {--yes} and nobody to answer (CI, a script, an AI agent): a
  // question would wait forever
  if (!options.install || (!options.yes && !input.isTTY)) {
    printInstallCommand(knownPackageManager, targetPath);

    return;
  }

  const packageManager = options.yes
    ? knownPackageManager
    : await askWhatToInstallWith(options, knownPackageManager);

  if (!packageManager) {
    return;
  }

  console.log(`\nInstalling dependencies with ${packageManager} ...\n`);

  const { status } = spawnSync(
    packageManager,
    getInstallArgs(packageManager, targetPath),
    {
      cwd: targetPath,
      stdio: 'inherit',
      env: { ...process.env, NODE_ENV: 'development' },
      // NOTE: on Windows a package manager is a {.cmd} file, which only a shell
      // starts. Every argument is a constant of this file.
      shell: process.platform === 'win32',
    },
  );

  if (status !== 0) {
    printInstallCommand(packageManager, targetPath);

    throw new Error('failed to install the dependencies.');
  }

  console.log(
    consoleColorize('BRIGHT_GREEN', 'Dependencies installed successfully.'),
  );
}

export { installConfigPackages };
export type { InstallOptions };
