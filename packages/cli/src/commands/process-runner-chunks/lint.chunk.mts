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

// NOTE: cmd reads the arguments on Windows (see above): the quotes keep a name
// with a space or an `&` in one piece. A name there never holds a quote.
const toFileArgs = (files: string[]) =>
  process.platform === 'win32' ? files.map((file) => `"${file}"`) : files;

const formatFilesCount = (count: number) =>
  `${count} changed ${count === 1 ? 'file' : 'files'}`;

/** Lints {files}, or everything without them. */
function execImmediateESLint({
  fix,
  files,
}: {
  fix: boolean;
  files?: string[] | undefined;
}) {
  if (files?.length === 0) {
    console.log('\nNo changed JS / TS files.');

    return true;
  }

  console.log(
    `\n🔍 Linting ${files ? `${formatFilesCount(files.length)} ` : 'JS / TS '}with ESLint ...`,
  );

  return execImmediateLinter('eslint', [
    ...(fix ? ['--fix'] : []),
    ...(files
      ? // NOTE: a changed file the config ignores is not a problem to report
        ['--no-warn-ignored', '--', ...toFileArgs(files)]
      : ['.']),
  ]);
}

/** Lints {files}, or everything without them. */
function execImmediateStylelint({
  fix,
  files,
}: {
  fix: boolean;
  files?: string[] | undefined;
}) {
  if (files?.length === 0) {
    console.log('\nNo changed SCSS files.');

    return true;
  }

  console.log(
    `\n🔍 Linting ${files ? `${formatFilesCount(files.length)} ` : 'SCSS '}with Stylelint ...`,
  );

  return execImmediateLinter('stylelint', [
    // NOTE: a package without styles is not an error
    '--allow-empty-input',
    ...(fix ? ['--fix'] : []),
    ...(files ? ['--', ...toFileArgs(files)] : ['**/*.scss']),
  ]);
}

export { execImmediateESLint, execImmediateStylelint };
