import fs from 'fs';
import path from 'path';

import { getChangedFiles } from '../../utils/index.mjs';

const JS_FILE_REGEXP = /\.[cm]?[jt]sx?$/u;
const SCSS_FILE_REGEXP = /\.scss$/u;

// NOTE: these change what the linters say about every file: their settings
// (Prettier's too, ESLint runs it) and the versions installed
const LINT_EVERYTHING_REGEXP =
  /^(\.?(eslint|stylelint|prettier)(\.|rc|ignore).*|\.editorconfig|package\.json|pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/u;

// NOTE: every system limits the length of a command (Windows: 32767
// characters). With this many files a full run costs little more anyway.
const MAX_FILES_LENGTH = 6000;

type FilesToLint = { js: string[]; scss: string[] };

/**
 * The changed files to lint, relative to {projectPath} and only those inside it;
 * or {null}: lint everything.
 */
function getChangedFilesToLint({
  base,
  projectPath,
}: {
  base?: string | undefined;
  projectPath: string;
}): FilesToLint | null {
  const changedFiles = getChangedFiles({
    ...(base && { base }),
    cwd: projectPath,
  });

  if (
    changedFiles.some((filePath) =>
      LINT_EVERYTHING_REGEXP.test(path.basename(filePath)),
    )
  ) {
    return null;
  }

  const files = changedFiles
    .filter((filePath) => fs.existsSync(filePath))
    .map((filePath) => path.relative(projectPath, filePath))
    .filter(
      (filePath) => !filePath.startsWith('..') && !path.isAbsolute(filePath),
    );

  const filesToLint = {
    js: files.filter((filePath) => JS_FILE_REGEXP.test(filePath)),
    scss: files.filter((filePath) => SCSS_FILE_REGEXP.test(filePath)),
  };

  return Object.values(filesToLint).some(
    (paths) => paths.join(' ').length > MAX_FILES_LENGTH,
  )
    ? null
    : filesToLint;
}

export { getChangedFilesToLint };
export type { FilesToLint };
