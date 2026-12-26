import { NODE_ENV, type NodeEnv, runtimePathById } from '@mainset/cli/runtime';
import path from 'path';
import type { Configuration } from 'webpack';
import webpack from 'webpack';
import { merge } from 'webpack-merge';

import { COMMON__WEBPACK_CONFIG_FRAGMENT } from './config-fragments/common.fragment.mjs';
import {
  IMAGES__RULE__WEBPACK_CONFIG_FRAGMENTS,
  SSR_SERVER_BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT,
  SSR_SERVER_FONTS__RULE__WEBPACK_CONFIG_FRAGMENT,
  createSSRServerCssRule,
} from './config-fragments/module-rules/index.mjs';

const SSR_SERVER_COMMON__WEBPACK_CONFIG_FRAGMENT: Configuration = {
  // common config
  ...(COMMON__WEBPACK_CONFIG_FRAGMENT.resolve && {
    resolve: COMMON__WEBPACK_CONFIG_FRAGMENT.resolve,
  }),

  // SSR server dedicated config
  target: 'node',
  output: {
    path: path.join(runtimePathById.dist, 'private'),
    filename: '[name].mjs',
    library: {
      type: 'module',
    },
    // NOTE: webpack >= 5.114 needs only this (it dropped {experiments.outputModule});
    // the pinned 5.110 needs both (a `module` library type turns it on as well)
    module: true,
  },
  // !IMPORTANT: webpack is pinned to ~5.110.3: 5.114's module concatenation drops a module
  // the SSR server bundle still uses (its import gone, the reference left: "X is not
  // defined" at render). Remove with the pin.
  experiments: { outputModule: true },
  module: {
    rules: [
      // common config
      SSR_SERVER_BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT,
      ...IMAGES__RULE__WEBPACK_CONFIG_FRAGMENTS,
      // do NOT bundle in SSR mode, because they are not used during rendering on the server
      SSR_SERVER_FONTS__RULE__WEBPACK_CONFIG_FRAGMENT,
    ],
  },
};

const SSR_SERVER_PROD__WEBPACK_CONFIG_FRAGMENT: Configuration = {
  mode: 'production',

  module: {
    rules: [createSSRServerCssRule(NODE_ENV.PRODUCTION)],
  },
};

const SSR_SERVER_DEV__WEBPACK_CONFIG_FRAGMENT: Configuration = {
  mode: 'development',
  devtool: 'inline-source-map',

  module: {
    rules: [createSSRServerCssRule(NODE_ENV.DEVELOPMENT)],
  },
};

const SSR_SERVER__WEBPACK_CONFIG_FRAGMENT__BY_NODE_ENV = {
  [NODE_ENV.PRODUCTION]: merge(
    SSR_SERVER_PROD__WEBPACK_CONFIG_FRAGMENT,
    SSR_SERVER_COMMON__WEBPACK_CONFIG_FRAGMENT,
  ),
  [NODE_ENV.DEVELOPMENT]: merge(
    SSR_SERVER_DEV__WEBPACK_CONFIG_FRAGMENT,
    SSR_SERVER_COMMON__WEBPACK_CONFIG_FRAGMENT,
  ),
};

/** The SSR server: {ssrServerConfig} compiled into `dist/private/ssr-server.config.mjs` */
const generateSsrServerEnvBasedConfig = (
  ssrServerConfig = path.join(runtimePathById.config, 'ssr-server.config.mts'),
): Configuration =>
  merge(
    // NOTE: the {NODE_ENV} handled and established in {verifyOrSetNodeEnv} of {ms-cli}
    SSR_SERVER__WEBPACK_CONFIG_FRAGMENT__BY_NODE_ENV[
      process.env.NODE_ENV! as NodeEnv
    ],
    { entry: { 'ssr-server.config': ssrServerConfig } },
  );

/**
 * {ssrServerConfig} giving the URLs of {ssrWebappConfig}: an imported image has
 * the same URL in the server's markup and in the browser, which holds the file.
 *
 * NOTE: not by {output.publicPath}. In a Node build webpack loads the server's
 * own chunks from it as well: `import("/96.mjs")`, so a lazy `import()` failed
 * at render. Those are next to the server's file ('auto'), wherever the
 * browser's files are.
 */
const withWebappPublicPath = (
  ssrServerConfig: Configuration,
  ssrWebappConfig: Configuration,
): Configuration => {
  const publicPath = ssrWebappConfig.output?.publicPath;

  // NOTE: 'auto' is only worked out in the browser: no URL to give
  if (!publicPath || publicPath === 'auto') {
    return ssrServerConfig;
  }

  return merge(
    {
      module: {
        generator: {
          // NOTE: no files: the webapp's build writes the same ones, where
          // they are served from
          'asset/resource': { publicPath, emit: false },
          // NOTE: for a rule of the project: small files inside the code, the
          // others as above
          asset: { publicPath, emit: false },
        },
      },
    },
    ssrServerConfig,
    {
      output: { publicPath: 'auto' },
      plugins: [
        new webpack.DefinePlugin({
          // NOTE: code reads it for the webapp's URLs (a router's basename)
          ...(typeof publicPath === 'string' && {
            // eslint-disable-next-line camelcase
            __webpack_public_path__: JSON.stringify(publicPath),
          }),
        }),
      ],
    },
  );
};

export { generateSsrServerEnvBasedConfig, withWebappPublicPath };
