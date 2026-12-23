import { spawnSync } from 'child_process';
import path from 'path';

function runGit(args: string[], cwd: string) {
  const { status, stdout, stderr, error } = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    // NOTE: Node's own limit, 1 MB, is a long list of files in a big repository
    maxBuffer: 64 * 1024 * 1024,
  });

  if (error) {
    throw new Error(`"--changed" needs Git: ${error.message}`);
  }

  return { hasPassed: status === 0, stdout, stderr: stderr.trim() };
}

function readGit(args: string[], cwd: string) {
  const { hasPassed, stdout, stderr } = runGit(args, cwd);

  if (!hasPassed) {
    throw new Error(`"--changed": git ${args[0]} failed: ${stderr}`);
  }

  return stdout;
}

/**
 * The absolute paths of the files changed in the whole repository, deleted ones
 * included: what isn't committed yet and, with a {base} (a branch, a commit),
 * the commits since HEAD left it. The same files as Vitest's {--changed}.
 */
function getChangedFiles({ base, cwd }: { base?: string; cwd: string }) {
  // NOTE: a path relative to {cwd} ("../../"), so that both spell it the same
  // way, behind a link or on Windows
  const repositoryRootPath = path.resolve(
    cwd,
    readGit(['rev-parse', '--show-cdup'], cwd).trim(),
  );

  // NOTE: an unknown base fails. Taken as "nothing changed", it would pass a
  // check that checked nothing.
  if (
    base &&
    !runGit(
      [
        'rev-parse',
        '--verify',
        '--quiet',
        '--end-of-options',
        `${base}^{commit}`,
      ],
      cwd,
    ).hasPassed
  ) {
    throw new Error(
      `"--changed": Git doesn't know "${base}". Fetch it first (a CI checkout has only the last commit).`,
    );
  }

  // NOTE: {-z}: names as they are, not quoted. {--no-renames}: a renamed file is
  // a deleted one and a new one.
  const listArgs = [
    ...(base
      ? [['diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`]]
      : []),
    ['diff', '--name-only', '--no-renames', '-z', '--cached'],
    ['ls-files', '--others', '--modified', '--exclude-standard', '-z'],
  ];
  const filePaths = listArgs.flatMap((args) =>
    readGit(args, repositoryRootPath).split('\0').filter(Boolean),
  );

  return [...new Set(filePaths)]
    .sort()
    .map((filePath) => path.join(repositoryRootPath, filePath));
}

export { getChangedFiles };
