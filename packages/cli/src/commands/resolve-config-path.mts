import fs from 'fs';
import path from 'path';

import { runtimePathById } from '../runtime/index.mjs';

/**
 * The config to run a tool with: the one {--config} names, else the first of
 * {projectPaths} the project has, else the preset.
 * NOTE: a {--config} that isn't there is an error. Replaced by the preset, a
 * typo built the app with the wrong config and said nothing.
 */
function resolveConfigPath({
  customPath,
  projectPaths,
  getPresetPath,
}: {
  customPath?: string | undefined;
  projectPaths: string[];
  getPresetPath: () => string;
}): string {
  if (customPath) {
    return resolveCustomConfigPath(customPath);
  }

  return (
    projectPaths
      .map((projectPath) => path.resolve(runtimePathById.root, projectPath))
      .find((projectPath) => fs.existsSync(projectPath)) ?? getPresetPath()
  );
}

/** {configPath}, relative to the project or absolute: throws if it isn't there. */
function resolveCustomConfigPath(configPath: string): string {
  const absolutePath = path.resolve(runtimePathById.root, configPath);

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`the config "${absolutePath}" does not exist.`);
  }

  return absolutePath;
}

export { resolveConfigPath, resolveCustomConfigPath };
