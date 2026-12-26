import { NODE_ENV, type NodeEnv } from '@mainset/cli/runtime';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import type { Configuration } from 'webpack';
import { merge } from 'webpack-merge';

import { DEV__WEBPACK_CONFIG_FRAGMENT } from './config-fragments/dev.fragment.mjs';
import { PROD__WEBPACK_CONFIG_FRAGMENT } from './config-fragments/prod.fragment.mjs';
import { SSR_WEBAPP__WEBPACK_CONFIG_FRAGMENT } from './config-fragments/ssr-webapp.fragment.mjs';
import { generateSsrServerEnvBasedConfig } from './ssr-server.generator.mjs';
import type { WebAppPaths } from './webapp-paths.mjs';

const WEBPACK_CONFIG_FRAGMENT__BY_NODE_ENV = {
  [NODE_ENV.PRODUCTION]: PROD__WEBPACK_CONFIG_FRAGMENT,
  [NODE_ENV.DEVELOPMENT]: DEV__WEBPACK_CONFIG_FRAGMENT,
};

/** An SSR app, [the SSR server, the Web App]: the fragments, with the app's files from {paths} */
const generateSsrEnvBasedConfigs = (
  paths: WebAppPaths,
): [ssrServerConfig: Configuration, ssrWebappConfig: Configuration] => {
  const ssrServerEnvBasedConfig = generateSsrServerEnvBasedConfig(
    paths.ssrServerConfig,
  );

  const ssrWebappGeneralConfig = merge(SSR_WEBAPP__WEBPACK_CONFIG_FRAGMENT, {
    // NOTE: the global styles come first, before the app's code
    entry: [...paths.globalStyles, paths.ssrEntry],
    plugins: [
      new HtmlWebpackPlugin({
        template: paths.htmlTemplate,
        filename: 'server.html',
      }),
    ],
  });

  const ssrWebappEnvBasedConfig = merge(
    // NOTE: the {NODE_ENV} handled and established in {verifyOrSetNodeEnv} of {ms-cli}
    WEBPACK_CONFIG_FRAGMENT__BY_NODE_ENV[process.env.NODE_ENV! as NodeEnv],
    ssrWebappGeneralConfig,
  );

  return [ssrServerEnvBasedConfig, ssrWebappEnvBasedConfig];
};

export { generateSsrEnvBasedConfigs };
