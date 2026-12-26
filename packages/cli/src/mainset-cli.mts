#!/usr/bin/env node
import { Command } from 'commander';
import fs from 'fs';

import {
  registerInitCommand,
  registerLintCommand,
  registerNodeSourcerCommand,
  registerPurgeCommand,
  registerSourceCodeCommand,
  registerTestCommand,
  registerWebAppCommand,
} from './commands/index.mjs';
import { verifyOrSetNodeEnv } from './utils/index.mjs';

// NOTE: the package's own, two folders above {dist/esm}
const { version } = JSON.parse(
  fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

const program = new Command();

program
  .name('ms-cli')
  .description('CLI to manage frontend tooling and infrastructure')
  .version(version)
  .hook('preAction', (_program, command) => {
    // !IMPORTANT: Set NODE_ENV is case it is not passed
    // NOTE: except for the tests, which have their own ("test")
    if (command.name() !== 'test') {
      verifyOrSetNodeEnv();
    }
  });

registerInitCommand(program);
registerLintCommand(program);
registerNodeSourcerCommand(program);
registerPurgeCommand(program);
registerSourceCodeCommand(program);
registerTestCommand(program);
registerWebAppCommand(program);

await program.parseAsync(process.argv);
