import { Command } from 'commander';

import type { TestKind } from '../testing/test-kind.mjs';
import { ALL_TEST_KINDS } from '../testing/test-kind.mjs';
import {
  consoleColorize,
  initProcessCatchErrorLogger,
} from '../utils/index.mjs';
import {
  execImmediatePlaywright,
  execImmediateVitest,
} from './process-runner-chunks/index.mjs';

function exitWithUsageError(message: string): never {
  console.error(
    consoleColorize('BRIGHT_YELLOW', `[mainset cli][test] ${message}`),
  );
  process.exit(1);
}

function registerTestCommand(program: Command) {
  program
    .command('test')
    .description(
      'Test the project: unit and integration tests (__tests__ folders) with Vitest, e2e tests (e2e folders) with Playwright',
    )
    .argument(
      '[runnerArgs...]',
      'Parts of file paths to run only those files, and any option of Vitest / Playwright',
    )
    .option(
      '-e, --exec <type>',
      `Test only: ${ALL_TEST_KINDS.join(', ')} (default: unit and integration)`,
    )
    .option('-c, --config <path>', 'Path to config file')
    .option('-w, --watch', 'Run again on every change (not e2e)', false)
    .option(
      '--coverage',
      'Report the lines the tests cover, in coverage/index.html (not e2e)',
      false,
    )
    .option(
      '--changed [base]',
      'Only the tests that import a file changed and not committed yet, or since a branch or a commit (not e2e)',
    )
    .option(
      '--install-browsers',
      'Download the browser e2e tests use, then run them (e2e only)',
      false,
    )
    // NOTE: the runner's own options (`-t <name>`, `--headed`) go to it as is
    .allowUnknownOption()
    .action((runnerArgs: string[], options) => {
      const exec = options.exec as TestKind | undefined;

      if (exec && !ALL_TEST_KINDS.includes(exec)) {
        exitWithUsageError(
          `Unknown exec type: "${exec}". Valid types: ${ALL_TEST_KINDS.join(', ')}`,
        );
      }

      if (
        exec === 'e2e' &&
        (options.watch || options.coverage || options.changed)
      ) {
        exitWithUsageError(
          '--watch, --coverage and --changed are not for e2e tests',
        );
      }

      if (exec !== 'e2e' && options.installBrowsers) {
        exitWithUsageError('--install-browsers needs "--exec e2e"');
      }

      console.log(`\n🏗️  [mainset cli] test${exec ? `: ${exec}` : ''}`);

      try {
        const hasPassed =
          exec === 'e2e'
            ? execImmediatePlaywright({
                configPath: options.config,
                installBrowsers: options.installBrowsers,
                runnerArgs,
              })
            : execImmediateVitest({
                testKind: exec,
                configPath: options.config,
                watch: options.watch,
                coverage: options.coverage,
                changed: options.changed,
                runnerArgs,
              });

        if (!hasPassed) {
          console.error(`\n${consoleColorize('BRIGHT_RED', 'Tests failed')}\n`);
          process.exit(1);
        }

        console.log('\n✅ Tests completed successfully\n');
      } catch (error) {
        initProcessCatchErrorLogger('test', error, exec);
      }
    });
}

export { registerTestCommand };
