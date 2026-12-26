import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

import { runtimePathById } from './path.mjs';

/**
 * The folder of an installed package, looked for as Node does: in the
 * {node_modules} of {fromPath} and of every folder above it. So a package
 * hoisted to a monorepo's root is found too.
 * NOTE: its real path. Under pnpm a package's dependencies are next to its real
 * folder, not next to the link in the project.
 */
function findPackagePath(
  packageName: string,
  fromPath: string = runtimePathById.root,
): string | null {
  for (let folderPath = fromPath; ; folderPath = path.dirname(folderPath)) {
    const packagePath = path.join(folderPath, 'node_modules', packageName);

    if (fs.existsSync(path.join(packagePath, 'package.json'))) {
      return fs.realpathSync(packagePath);
    }

    if (path.dirname(folderPath) === folderPath) {
      return null;
    }
  }
}

/** The folder of a package the project has to have: see {findPackagePath}. */
function resolveHostPackagePath(hostPackageName: string): string {
  const hostPackagePath = findPackagePath(hostPackageName);

  if (!hostPackagePath) {
    throw new Error(
      `"${hostPackageName}" is not installed — add it to the project's devDependencies.`,
    );
  }

  return hostPackagePath;
}

/**
 * The JS file behind a package's command: what {node_modules/.bin/<binName>}
 * starts. Node runs it with no shell and no launcher in between, so it takes
 * any argument as it is, on every system.
 */
function resolvePackageBinPath(packagePath: string, binName: string): string {
  const { name, bin } = JSON.parse(
    fs.readFileSync(path.join(packagePath, 'package.json'), 'utf8'),
  ) as { name: string; bin?: string | Record<string, string> };

  const binPath = typeof bin === 'string' ? bin : bin?.[binName];

  if (!binPath) {
    throw new Error(`"${name}" has no "${binName}" command.`);
  }

  return path.join(packagePath, binPath);
}

/**
 * The path of {dependencyPackageName}, a dependency of {hostPackageName}: its
 * folder, or its entry file when only this CLI can reach it.
 */
function resolveHostPackageNodeModulesPath(
  hostPackageName: string,
  dependencyPackageName: string,
) {
  const hostPackagePath = findPackagePath(hostPackageName);

  return (
    (hostPackagePath &&
      findPackagePath(dependencyPackageName, hostPackagePath)) ??
    fileURLToPath(import.meta.resolve(dependencyPackageName))
  );
}

/** The launcher of a command, in the {node_modules/.bin} of the project. */
function resolveHostPackageBinForCLICommandPath(
  hostPackageName: string,
  cliCommandName: string,
) {
  const hostPackageBinPath = path.join(
    runtimePathById.root,
    `node_modules/${hostPackageName}/node_modules/.bin/${cliCommandName}`,
  );

  return fs.realpathSync(
    fs.existsSync(hostPackageBinPath)
      ? hostPackageBinPath
      : path.join(runtimePathById.root, `node_modules/.bin/${cliCommandName}`),
  );
}

/** What {import} / {require} of {moduleName} gives inside {packagePath}. */
const resolveModuleFromPackage = (packagePath: string, moduleName: string) =>
  createRequire(path.join(packagePath, 'package.json')).resolve(moduleName);

export {
  findPackagePath,
  resolveHostPackageBinForCLICommandPath,
  resolveHostPackageNodeModulesPath,
  resolveHostPackagePath,
  resolveModuleFromPackage,
  resolvePackageBinPath,
};
