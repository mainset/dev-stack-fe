import { Command, Option } from 'commander';
import fs from 'node:fs';
import path from 'node:path';

import { runtimePathById } from '../../runtime/index.mjs';
import { initProcessCatchErrorLogger } from '../../utils/index.mjs';
import { copyTemplate } from './copy-template.mjs';
import {
  type InstallOptions,
  installConfigPackages,
} from './install-config-packages.mjs';
import { PACKAGE_MANAGERS } from './package-manager.mjs';

const INIT_MODES = ['application', 'config'] as const;

interface InitOptions extends InstallOptions {
  mode: (typeof INIT_MODES)[number];
  path: string;
  keepExisting: boolean;
}

function initApplication(appName: string | undefined, options: InitOptions) {
  if (!appName) {
    throw new Error('the app needs a name: ms-cli init <appName>');
  }

  const targetPath = path.resolve(runtimePathById.root, options.path, appName);

  if (fs.existsSync(targetPath)) {
    throw new Error(`"${targetPath}" already exists.`);
  }

  copyTemplate('application', targetPath);

  console.log(`\n✅ Application "${appName}" initialized successfully.\n`);
}

// NOTE: Git doesn't run the hooks in {.husky} until husky has set them up, and
// says nothing about it: a wrong commit message would pass. With `|| true`,
// because an install without devDependencies (an image) runs {prepare} too
function printGitHooksCommand(targetPath: string) {
  const packageJsonPath = path.join(targetPath, 'package.json');
  const { scripts } = fs.existsSync(packageJsonPath)
    ? JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'))
    : {};

  if (!scripts?.prepare) {
    console.log(
      '\nTurn on the Git hooks, once husky is installed:\n\n  npm pkg set scripts.prepare="husky || true" && npm run prepare\n',
    );
  }
}

async function initConfiguration(
  folderName: string | undefined,
  options: InitOptions,
) {
  const targetPath = path.resolve(
    runtimePathById.root,
    options.path,
    folderName ?? '',
  );

  const keptFilePaths = copyTemplate('configuration', targetPath, options);

  if (keptFilePaths.length > 0) {
    console.log(`\nKept as they are: ${keptFilePaths.join(', ')}`);
  }

  console.log('\n✅ Configuration initialized successfully.\n');

  await installConfigPackages(targetPath, options);

  printGitHooksCommand(targetPath);
}

const INIT__BY_MODE = {
  application: initApplication,
  config: initConfiguration,
} as const;

function registerInitCommand(program: Command) {
  program
    .command('init [appName]')
    .description('Create an app, or add the configuration files to a project')
    .addOption(
      new Option('-m, --mode <type>', 'What to create')
        .choices(INIT_MODES)
        .default('application'),
    )
    .option('-p, --path <relativePath>', 'Where to create it', './')
    .option(
      '-y, --yes',
      'Config mode: install what the files need, without asking',
      false,
    )
    .option('--no-install', 'Config mode: only write the files')
    .addOption(
      new Option(
        '--package-manager <name>',
        'Config mode: what to install with (default: the one of the project)',
      ).choices(PACKAGE_MANAGERS),
    )
    .option(
      '--keep-existing',
      'Config mode: leave the files the project already has',
      false,
    )
    .action(async (appName: string | undefined, options: InitOptions) => {
      console.log(`\n🏗️  [mainset cli] init: ${options.mode}`);

      try {
        await INIT__BY_MODE[options.mode](appName, options);
      } catch (error) {
        initProcessCatchErrorLogger('init', error, options.mode);
      }
    });
}

export { registerInitCommand };
