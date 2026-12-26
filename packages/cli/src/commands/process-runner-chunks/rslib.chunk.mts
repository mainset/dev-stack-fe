import path from 'path';

import {
  findPackagePath,
  resolveHostPackagePath,
  resolvePackageBinPath,
} from '../../runtime/index.mjs';
import { runRequiredNodeScript, startNodeScript } from '../../utils/index.mjs';

const BUILDER_PACKAGE_NAME = '@mainset/builder-rslib';

const CONFIG_FILE_NAME__BY_TARGET = {
  node: 'rslib.node-sourcer.config.mjs',
  web: 'rslib.web-package.config.mjs',
  react: 'rslib.react.config.mjs',
} as const;

type NodeSourcerTarget = keyof typeof CONFIG_FILE_NAME__BY_TARGET;

const NODE_SOURCER_TARGETS = Object.keys(
  CONFIG_FILE_NAME__BY_TARGET,
) as NodeSourcerTarget[];

/** The config of @mainset/builder-rslib for a package without its own. */
const getRslibPresetConfigPath = (target: NodeSourcerTarget) =>
  path.join(
    resolveHostPackagePath(BUILDER_PACKAGE_NAME),
    'dist/esm',
    CONFIG_FILE_NAME__BY_TARGET[target],
  );

/** The Rslib @mainset/builder-rslib comes with. */
function getRslibCLICommandPath() {
  const rslibPackagePath = findPackagePath(
    '@rslib/core',
    resolveHostPackagePath(BUILDER_PACKAGE_NAME),
  );

  if (!rslibPackagePath) {
    throw new Error(
      `"@rslib/core" is not installed: it comes with "${BUILDER_PACKAGE_NAME}". Install the dependencies again.`,
    );
  }

  return resolvePackageBinPath(rslibPackagePath, 'rslib');
}

interface RslibBuildParams {
  rslibCLICommandPath: string;
  configPath: string;
  /** Every source file compiled on its own, instead of one bundle */
  bundless: boolean;
}

const getRslibBuildArgs = ({ configPath, bundless }: RslibBuildParams) => [
  'build',
  '--config',
  configPath,
  ...(bundless ? ['--no-bundle'] : []),
];

const getRslibBuildEnv = ({ bundless }: RslibBuildParams) => ({
  MS_CLI__RSLIB_BUNDLESS_MODE: bundless ? 'true' : undefined,
});

function execImmediateRslibBuild(params: RslibBuildParams) {
  console.log('\n📦 Compiling Source Code with Rslib ...');
  runRequiredNodeScript(params.rslibCLICommandPath, getRslibBuildArgs(params), {
    toolName: 'Rslib',
    env: getRslibBuildEnv(params),
  });
}

function runStreamingRslibBuild(params: RslibBuildParams) {
  console.log('\n📦 Compiling Source Code with Rslib in watch mode ...');
  startNodeScript(
    params.rslibCLICommandPath,
    [...getRslibBuildArgs(params), '--watch'],
    { env: getRslibBuildEnv(params) },
  );
}

export {
  execImmediateRslibBuild,
  getRslibCLICommandPath,
  getRslibPresetConfigPath,
  NODE_SOURCER_TARGETS,
  runStreamingRslibBuild,
};
export type { NodeSourcerTarget };
