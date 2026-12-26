import { getActiveProxyRules, runtimePathById } from '@mainset/cli/runtime';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import type { Configuration as WebpackConfig } from 'webpack';
import type {
  Configuration as DevServerConfig,
  ProxyConfigArrayItem,
} from 'webpack-dev-server';
import { merge } from 'webpack-merge';

import type { WebAppPaths } from './webapp-paths.mjs';
import { resolveWebAppPaths } from './webapp-paths.mjs';
import { generateCsrWebappEnvBasedConfig } from './webapp.csr.config.mjs';

const proxyConfigPath = path.join(runtimePathById.config, 'proxy.config.mjs');
const proxyRules: ProxyConfigArrayItem[] = fs.existsSync(proxyConfigPath)
  ? getActiveProxyRules(
      (await import(pathToFileURL(proxyConfigPath).href)).default,
    )
  : [];

/** A client-rendered app served by webpack-dev-server, built from {paths} */
const generateCsrDevServerWebappEnvBasedConfig = (
  paths: WebAppPaths,
): WebpackConfig & DevServerConfig =>
  merge(generateCsrWebappEnvBasedConfig(paths), {
    devServer: {
      port: process.env.PORT || 3000,
      // NOTE: nothing but the build, which has the {public} folder in it
      // (createPublicAssetsCopyPlugin). It was the whole project folder: its
      // source and settings, for anyone on the same network, and a watch on
      // every file of {node_modules} (EMFILE on big projects).
      static: false,
      historyApiFallback: true,
      hot: true,
      proxy: proxyRules,
    },
  });

export { generateCsrDevServerWebappEnvBasedConfig };

export default generateCsrDevServerWebappEnvBasedConfig(resolveWebAppPaths());
