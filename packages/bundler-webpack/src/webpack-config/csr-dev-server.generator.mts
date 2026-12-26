import { getActiveProxyRules, runtimePathById } from '@mainset/cli/runtime';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import type { Configuration } from 'webpack';
import type { ProxyConfigArrayItem } from 'webpack-dev-server';
import { merge } from 'webpack-merge';

import { generateCsrWebappEnvBasedConfig } from './csr-webapp.generator.mjs';
import type { WebAppPaths } from './webapp-paths.mjs';

const proxyConfigPath = path.join(runtimePathById.config, 'proxy.config.mjs');
const proxyConfigByPath: Record<string, ProxyConfigArrayItem> = fs.existsSync(
  proxyConfigPath,
)
  ? (await import(pathToFileURL(proxyConfigPath).href)).default
  : {};

/** A client-rendered app served by webpack-dev-server, built from {paths} */
const generateCsrDevServerWebappEnvBasedConfig = (
  paths: WebAppPaths,
): Configuration =>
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
      proxy: getActiveProxyRules(proxyConfigByPath),
    },
  });

/**
 * The history fallback of {config} giving the page from where it is: under
 * {output.publicPath}, which the dev server serves the build at. By itself it
 * asks for `/index.html`, whatever the public path is.
 */
function withHistoryFallbackToPage(config: Configuration): Configuration {
  const { devServer, output } = config;
  const publicPath = output?.publicPath;

  if (
    !devServer ||
    !devServer.historyApiFallback ||
    typeof publicPath !== 'string' ||
    publicPath === 'auto'
  ) {
    return config;
  }

  // NOTE: of a whole URL (`http://localhost:3001/app/`), the dev server serves
  // the path
  const { pathname } = new URL(publicPath, 'http://localhost');

  return {
    ...config,
    devServer: {
      ...devServer,
      historyApiFallback: {
        index: `${pathname}index.html`,
        ...(typeof devServer.historyApiFallback === 'object' &&
          devServer.historyApiFallback),
      },
    },
  };
}

export { generateCsrDevServerWebappEnvBasedConfig, withHistoryFallbackToPage };
