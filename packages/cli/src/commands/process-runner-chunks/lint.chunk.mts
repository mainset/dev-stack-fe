import { spawnSync } from 'child_process';

import { resolveHostPackageBinForCLICommandPath } from '../../runtime/index.mjs';

// NOTE: {eslint} and {stylelint} are the project's own — peerDependencies of
// @mainset/dev-stack-fe, which `ms-cli init` installs into the project
function getLinterCLICommandPath(cliCommandName: 'eslint' | 'stylelint') {
  try {
    return resolveHostPackageBinForCLICommandPath(
      '@mainset/dev-stack-fe',
      cliCommandName,
    );
  } catch {
    throw new Error(
      `"${cliCommandName}" is not installed — add it to the project's devDependencies.`,
    );
  }
}

/**
 * Runs a linter to its end and returns whether it passed. Unlike
 * {execImmediateCommand}, a failed run doesn't exit the process, so the
 * next linter still runs and reports its problems too.
 */
function execImmediateLinter(
  cliCommandName: 'eslint' | 'stylelint',
  args: string[],
) {
  // NOTE: no POSIX shell — the arguments reach the linter as they are, so the
  // linter expands `**/*.scss` itself (sh would expand it first, and without
  // `globstar` it reads `**` as `*`). Windows still needs one, cmd: that's
  // what runs the {.cmd} launcher in node_modules/.bin, and cmd expands no
  // globs, so the same holds there.
  const { status, error } = spawnSync(
    getLinterCLICommandPath(cliCommandName),
    args,
    { stdio: 'inherit', shell: process.platform === 'win32' },
  );

  if (error) {
    throw error;
  }

  return status === 0;
}

function execImmediateESLint({ fix }: { fix: boolean }) {
  console.log('\n🔍 Linting JS / TS with ESLint ...');

  return execImmediateLinter('eslint', ['.', ...(fix ? ['--fix'] : [])]);
}

function execImmediateStylelint({ fix }: { fix: boolean }) {
  console.log('\n🔍 Linting SCSS with Stylelint ...');

  return execImmediateLinter('stylelint', [
    '**/*.scss',
    // NOTE: a package without styles is not an error
    '--allow-empty-input',
    ...(fix ? ['--fix'] : []),
  ]);
}

export { execImmediateESLint, execImmediateStylelint };
