import { spawnSync } from 'node:child_process';
import { stdin as input, stdout as output } from 'node:process';
import * as readline from 'node:readline/promises';

import { consoleColorize } from '../../utils/index.mjs';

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

const PACKAGE_MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'] as const;

type PackageManager = (typeof PACKAGE_MANAGERS)[number];

const isPackageManager = (name: string): name is PackageManager =>
  (PACKAGE_MANAGERS as readonly string[]).includes(name);

const getInstallArgs = (packageManager: PackageManager) => [
  packageManager === 'npm' ? 'install' : 'add',
  '-D',
  ...CONFIG_PACKAGES,
];

async function askPackageManager(
  rl: readline.Interface,
): Promise<PackageManager> {
  const answer = (
    await rl.question(
      `Which package manager do you use? (${PACKAGE_MANAGERS.join('/')}) [npm]: `,
    )
  )
    .trim()
    .toLowerCase();

  if (!answer) {
    return 'npm';
  }

  // NOTE: asked again, never run: the answer becomes a command
  return isPackageManager(answer) ? answer : askPackageManager(rl);
}

/** {null}: don't install. */
async function askWhatToInstallWith(): Promise<PackageManager | null> {
  const rl = readline.createInterface({ input, output });

  try {
    const answer = await rl.question(
      'Do you want to install development dependencies (@mainset/dev-stack-fe etc.)? (Y/n) ',
    );

    return answer.trim().toLowerCase() === 'n'
      ? null
      : await askPackageManager(rl);
  } finally {
    rl.close();
  }
}

const printInstallCommand = (packageManager: PackageManager) => {
  console.log(
    `Install what the configuration needs:\n\n  ${[packageManager, ...getInstallArgs(packageManager)].join(' ')}\n`,
  );
};

/** Offers to install the tools the configuration files are for. */
async function installConfigPackages(targetPath: string) {
  // NOTE: nobody to answer (CI, a script, an AI agent): a question would wait
  // forever
  if (!input.isTTY) {
    printInstallCommand('npm');

    return;
  }

  const packageManager = await askWhatToInstallWith();

  if (!packageManager) {
    return;
  }

  console.log(`\nInstalling dependencies with ${packageManager} ...\n`);

  const { status } = spawnSync(packageManager, getInstallArgs(packageManager), {
    cwd: targetPath,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'development' },
    // NOTE: on Windows a package manager is a {.cmd} file, which only a shell
    // starts. Every argument is a constant of this file.
    shell: process.platform === 'win32',
  });

  if (status === 0) {
    console.log(
      consoleColorize('BRIGHT_GREEN', 'Dependencies installed successfully.'),
    );

    return;
  }

  console.error(
    consoleColorize('BRIGHT_RED', '\nFailed to install the dependencies.'),
  );
  printInstallCommand(packageManager);
}

export { installConfigPackages };
