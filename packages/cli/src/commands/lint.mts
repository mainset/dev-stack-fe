import { Command } from 'commander';

import { runtimePathById } from '../runtime/index.mjs';
import {
  consoleColorize,
  initProcessCatchErrorLogger,
} from '../utils/index.mjs';
import {
  execImmediateESLint,
  execImmediateStylelint,
  getChangedFilesToLint,
} from './process-runner-chunks/index.mjs';

const ALL_LINT_TARGETS = ['js', 'css'] as const;

type LintTarget = (typeof ALL_LINT_TARGETS)[number];

function registerLintCommand(program: Command) {
  program
    .command('lint')
    .description(
      'Lint the project: JS / TS with ESLint and SCSS with Stylelint, each with its own config',
    )
    .option(
      '-e, --exec <type>',
      `Lint only: ${ALL_LINT_TARGETS.join(' or ')} (default: both)`,
    )
    .option('--fix', 'Fix the problems the linters can fix', false)
    .option(
      '--changed [base]',
      'Lint only the files changed and not committed yet, or since a branch or a commit',
    )
    .action((options) => {
      const exec = options.exec as LintTarget | undefined;

      if (exec && !ALL_LINT_TARGETS.includes(exec)) {
        console.error(
          consoleColorize(
            'BRIGHT_YELLOW',
            `[mainset cli][lint] Unknown exec type: "${exec}". Valid types: ${ALL_LINT_TARGETS.join(', ')}`,
          ),
        );
        process.exit(1);
      }

      console.log(`\n🏗️  [mainset cli] lint${exec ? `: ${exec}` : ''}`);

      try {
        const fix = Boolean(options.fix);
        const failedLinters: string[] = [];
        const changedFiles = options.changed
          ? getChangedFilesToLint({
              base: options.changed === true ? undefined : options.changed,
              projectPath: runtimePathById.root,
            })
          : null;

        if (options.changed && !changedFiles) {
          console.log(
            '\nLinting everything: the linters’ settings or versions changed, or very many files.',
          );
        }

        // NOTE: every linter runs, even after one failed — one run shows all
        // the problems
        if (!exec || exec === 'js') {
          if (!execImmediateESLint({ fix, files: changedFiles?.js })) {
            failedLinters.push('ESLint');
          }
        }

        if (!exec || exec === 'css') {
          if (!execImmediateStylelint({ fix, files: changedFiles?.scss })) {
            failedLinters.push('Stylelint');
          }
        }

        if (failedLinters.length > 0) {
          console.error(
            `\n${consoleColorize(
              'BRIGHT_RED',
              `Lint failed: ${failedLinters.join(' and ')} found problems`,
            )}\n`,
          );
          process.exit(1);
        }

        console.log('\n✅ Lint completed successfully\n');
      } catch (error) {
        initProcessCatchErrorLogger('lint', error, exec);
      }
    });
}

export { registerLintCommand };
