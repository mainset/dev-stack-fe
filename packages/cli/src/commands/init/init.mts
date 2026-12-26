import { Command, Option } from 'commander';
import fs from 'node:fs';
import path from 'node:path';

import { runtimePathById } from '../../runtime/index.mjs';
import { initProcessCatchErrorLogger } from '../../utils/index.mjs';
import { copyTemplate } from './copy-template.mjs';
import { installConfigPackages } from './install-config-packages.mjs';

const INIT_MODES = ['application', 'config'] as const;

interface InitOptions {
  mode: (typeof INIT_MODES)[number];
  path: string;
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

async function initConfiguration(
  folderName: string | undefined,
  options: InitOptions,
) {
  const targetPath = path.resolve(
    runtimePathById.root,
    options.path,
    folderName ?? '',
  );

  copyTemplate('configuration', targetPath);

  console.log('\n✅ Configuration initialized successfully.\n');

  await installConfigPackages(targetPath);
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
