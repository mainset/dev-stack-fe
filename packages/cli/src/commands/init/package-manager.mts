import fs from 'node:fs';
import path from 'node:path';

const PACKAGE_MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'] as const;

type PackageManager = (typeof PACKAGE_MANAGERS)[number];

const PACKAGE_MANAGER__BY_LOCK_FILE_NAME: Record<string, PackageManager> = {
  'pnpm-lock.yaml': 'pnpm',
  'yarn.lock': 'yarn',
  'bun.lock': 'bun',
  'package-lock.json': 'npm',
};

const isPackageManager = (name: string): name is PackageManager =>
  (PACKAGE_MANAGERS as readonly string[]).includes(name);

/**
 * The package manager of the project at {projectPath}: by its lock file, there
 * or in a folder above (a monorepo's root), or else the one that runs this
 * command (`pnpm dlx`, `yarn dlx`…).
 */
function detectPackageManager(projectPath: string): PackageManager {
  const lockFileName = Object.keys(PACKAGE_MANAGER__BY_LOCK_FILE_NAME).find(
    (fileName) => fs.existsSync(path.join(projectPath, fileName)),
  );

  if (lockFileName) {
    return PACKAGE_MANAGER__BY_LOCK_FILE_NAME[lockFileName] as PackageManager;
  }

  const parentPath = path.dirname(projectPath);

  if (parentPath !== projectPath) {
    return detectPackageManager(parentPath);
  }

  // NOTE: e.g. `pnpm/12.30.1 npm/? node/v26.15.1 darwin arm64`
  const runnerName = process.env.npm_config_user_agent?.split('/')[0] ?? '';

  return isPackageManager(runnerName) ? runnerName : 'npm';
}

export { detectPackageManager, isPackageManager, PACKAGE_MANAGERS };
export type { PackageManager };
