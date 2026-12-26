import {
  findPackagePath,
  resolvePackageBinPath,
} from '../../runtime/index.mjs';
import { runNodeScript } from '../../utils/index.mjs';

type LinterName = 'eslint' | 'stylelint';

// NOTE: {eslint} and {stylelint} are the project's own — peerDependencies of
// @mainset/dev-stack-fe, which `ms-cli init` installs into the project. Under
// pnpm, one the project doesn't list itself is only next to dev-stack-fe.
function getLinterCLICommandPath(linterName: LinterName) {
  const devStackPackagePath = findPackagePath('@mainset/dev-stack-fe');
  const linterPackagePath =
    findPackagePath(linterName) ??
    (devStackPackagePath && findPackagePath(linterName, devStackPackagePath));

  if (!linterPackagePath) {
    throw new Error(
      `"${linterName}" is not installed — add it to the project's devDependencies.`,
    );
  }

  return resolvePackageBinPath(linterPackagePath, linterName);
}

// NOTE: a failed run doesn't end the process, so the next linter still runs
// and reports its problems too
const execImmediateLinter = (linterName: LinterName, args: string[]) =>
  runNodeScript(getLinterCLICommandPath(linterName), args);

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
        ['--no-warn-ignored', '--', ...files]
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
    ...(files ? ['--', ...files] : ['**/*.scss']),
  ]);
}

export { execImmediateESLint, execImmediateStylelint };
