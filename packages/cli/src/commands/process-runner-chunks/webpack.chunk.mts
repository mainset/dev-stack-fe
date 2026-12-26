import path from 'path';

import {
  findPackagePath,
  resolveHostPackagePath,
  resolvePackageBinPath,
} from '../../runtime/index.mjs';
import { runRequiredNodeScript, startNodeScript } from '../../utils/index.mjs';

const BUNDLER_PACKAGE_NAME = '@mainset/bundler-webpack';

const SERVE_MODES = ['ssr', 'csr'] as const;

type ServeMode = (typeof SERVE_MODES)[number];

/** A config of @mainset/bundler-webpack, for an app without its own. */
const getWebpackPresetConfigPath = (
  presetName: 'webapp.ssr' | 'webapp.csr' | 'dev-server.csr',
) =>
  path.join(
    resolveHostPackagePath(BUNDLER_PACKAGE_NAME),
    'dist/esm/webpack-config',
    `${presetName}.config.mjs`,
  );

/** The webpack @mainset/bundler-webpack comes with: its configs are for it. */
function getWebpackCLICommandPath() {
  const webpackPackagePath = findPackagePath(
    'webpack',
    resolveHostPackagePath(BUNDLER_PACKAGE_NAME),
  );

  if (!webpackPackagePath) {
    throw new Error(
      `"webpack" is not installed: it comes with "${BUNDLER_PACKAGE_NAME}". Install the dependencies again.`,
    );
  }

  return resolvePackageBinPath(webpackPackagePath, 'webpack');
}

interface WebpackParams {
  webpackCLICommandPath: string;
  configPath: string;
}

function execImmediateWebpackBuild({
  webpackCLICommandPath,
  configPath,
  serveMode,
}: WebpackParams & { serveMode: ServeMode }) {
  console.log(
    `\n📦 Compiling ${serveMode.toUpperCase()} WebApp with Webpack ...`,
  );
  runRequiredNodeScript(webpackCLICommandPath, ['--config', configPath], {
    toolName: 'webpack',
    env: { MS_CLI__WEBPACK_SERVE_MODE: serveMode },
  });
}

/** webpack-dev-server, for a client-rendered app. */
function runStreamingWebpackDevServer({
  webpackCLICommandPath,
  configPath,
  open,
}: WebpackParams & { open: boolean }) {
  startNodeScript(
    webpackCLICommandPath,
    ['serve', '--config', configPath, ...(open ? ['--open'] : [])],
    { env: { MS_CLI__WEBPACK_SERVE_MODE: 'csr' } },
  );
}

export {
  execImmediateWebpackBuild,
  getWebpackCLICommandPath,
  getWebpackPresetConfigPath,
  runStreamingWebpackDevServer,
  SERVE_MODES,
};
export type { ServeMode };
