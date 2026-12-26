import type { Configuration } from 'webpack';
import { merge } from 'webpack-merge';

import {
  type GenerateWebpackConfigOptions,
  type WebAppWebpackConfig,
  type WebpackConfigExtension,
  extendWebpackConfig,
  generateEnvBasedWebpackConfig,
} from '../generate-webpack-config.mjs';
import {
  generateModuleFederationCommonWebpackConfigFragment,
  generateModuleFederationSSRContainerWebpackConfig,
  generateModuleFederationSSRServerWebpackConfigFragment,
  generateModuleFederationWebappWebpackConfigFragment,
} from './module-federation.fragment.mjs';
import type { ModuleFederationConfig } from './module-federation.types.mjs';

interface GenerateModuleFederationWebpackConfigOptions extends GenerateWebpackConfigOptions {
  extend?: GenerateWebpackConfigOptions['extend'] & {
    /** The server build of a remote's exposed modules. Not used in CSR mode */
    ssrContainer?: WebpackConfigExtension | undefined;
  };
}

/**
 * {generateEnvBasedWebpackConfig} for an app that uses Module Federation: a
 * host, a remote, or both.
 *
 * - CSR mode: one config, the webapp's.
 * - SSR mode: `[the SSR server, the webapp]`, and for a remote also the
 *   container its hosts' SSR servers load.
 */
function generateModuleFederationWebpackConfig(
  moduleFederationConfig: ModuleFederationConfig,
  extendedWebpackConfig: WebAppWebpackConfig = {},
  { paths, extend = {} }: GenerateModuleFederationWebpackConfigOptions = {},
): Configuration | Configuration[] {
  const { exposes, remotes = {} } = moduleFederationConfig;
  const isHost = Object.keys(remotes).length > 0;

  const webpackConfig = merge<Configuration>(
    generateModuleFederationCommonWebpackConfigFragment(moduleFederationConfig),
    extendedWebpackConfig,
  );

  const generatedConfig = generateEnvBasedWebpackConfig(webpackConfig, {
    ...(paths && { paths }),
    extend: {
      webapp: (config) =>
        extendWebpackConfig(
          config,
          generateModuleFederationWebappWebpackConfigFragment(
            moduleFederationConfig,
          ),
          extend.webapp,
        ),
      ssrServer: (config) =>
        extendWebpackConfig(
          config,
          isHost
            ? generateModuleFederationSSRServerWebpackConfigFragment(
                moduleFederationConfig,
              )
            : undefined,
          extend.ssrServer,
        ),
    },
  });

  if (!Array.isArray(generatedConfig) || !exposes) {
    return generatedConfig;
  }

  return [
    ...generatedConfig,
    extendWebpackConfig(
      generateModuleFederationSSRContainerWebpackConfig(
        webpackConfig,
        moduleFederationConfig,
      ),
      extend.ssrContainer,
    ),
  ];
}

export { generateModuleFederationWebpackConfig };
export type { GenerateModuleFederationWebpackConfigOptions };
