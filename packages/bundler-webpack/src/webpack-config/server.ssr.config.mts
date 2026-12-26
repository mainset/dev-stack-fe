import type { NodeEnv } from '@mainset/cli/runtime';
import { NODE_ENV, runtimePathById } from '@mainset/cli/runtime';
import path from 'path';
import type { Configuration } from 'webpack';
import webpack from 'webpack';
import { merge } from 'webpack-merge';

import { resolveDependencyPath } from '../resolve-dependency.mjs';
import { COMMON__WEBPACK_CONFIG_FRAGMENT } from './config-fragments/common.fragment.mjs';
import {
  CSS_LOADER__DEV_RULE_USE_OPTIONS__WEBPACK_CONFIG_CHUNK,
  CSS_LOADER__PROD_RULE_USE_OPTIONS__WEBPACK_CONFIG_CHUNK,
  CSS_MODULES__RULE_TEST_REGEX__WEBPACK_CONFIG_CHUNK,
  CSS_STYLES__RULE_TEST_REGEX__WEBPACK_CONFIG_CHUNK,
  CSS_STYLES__RULE_USE_OPTIONS__WEBPACK_CONFIG_CHUNK,
  FONTS__RULE_TEST_REGEX__WEBPACK_CONFIG_CHUNK,
  IMAGES__RULE__WEBPACK_CONFIG_FRAGMENTS,
  SSR_SERVER_BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT,
} from './config-fragments/module-rules/index.mjs';

const nullLoaderModuleRules = [
  FONTS__RULE_TEST_REGEX__WEBPACK_CONFIG_CHUNK,
].map((ruleTestRegexWebpackConfigFragment) => ({
  ...ruleTestRegexWebpackConfigFragment,
  use: resolveDependencyPath('null-loader'),
}));

const SSR_SERVER_COMMON__WEBPACK_CONFIG_FRAGMENT: Configuration = {
  // common config
  ...(COMMON__WEBPACK_CONFIG_FRAGMENT.resolve && {
    resolve: COMMON__WEBPACK_CONFIG_FRAGMENT.resolve,
  }),

  // SSR server dedicated config
  target: 'node',
  // entry: {
  //   'ssr-server.config': path.join(
  //     runtimePathById.config,
  //     'ssr-server.config.mts',
  //   ),
  // },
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
  /*
  optimization: {
    // !IMPORTANT: {splitChunks} is designed to optimize the client-side JavaScript
    // When bundling for SSR, splitting chunks usually doesn't make sense, and even breaks SSR — because:
    // - The server expects a single, self-contained entry file.
    // - Lazy-loaded chunks may not be resolvable during SSR runtime.
    splitChunks: false,
  },
  */
  module: {
    rules: [
      // common config
      SSR_SERVER_BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT,
      ...IMAGES__RULE__WEBPACK_CONFIG_FRAGMENTS,
      // do NOT bundle in SSR mode, because they are not used during rendering on the server
      ...nullLoaderModuleRules,
    ],
  },
};

const generateSSRCssStylesRuleWebpackConfigFragment = ({
  mode,
}: {
  mode: NodeEnv;
}) => {
  const CSS_LOADER__RULE_USE_OPTIONS__BY_MODE = {
    [NODE_ENV.PRODUCTION]:
      CSS_LOADER__PROD_RULE_USE_OPTIONS__WEBPACK_CONFIG_CHUNK,
    [NODE_ENV.DEVELOPMENT]:
      CSS_LOADER__DEV_RULE_USE_OPTIONS__WEBPACK_CONFIG_CHUNK,
  };

  return {
    ...CSS_STYLES__RULE_TEST_REGEX__WEBPACK_CONFIG_CHUNK,
    oneOf: [
      // CSS Modules
      {
        ...CSS_MODULES__RULE_TEST_REGEX__WEBPACK_CONFIG_CHUNK,
        use: [
          // NOTE: allow {css-loader} to transform CSS Modules to hashed class names while rendering HTML
          merge(CSS_LOADER__RULE_USE_OPTIONS__BY_MODE[mode], {
            options: {
              modules: {
                // !IMPORTANT: attach transformed CSS Modules class names into HTML
                // without compiling CSS inside JS file
                exportOnlyLocals: true,
                // - {exportOnlyLocals: true} tells css-loader to only export the mapping of class names to hashes
                //    (for use in SSR), and not to emit or bundle any CSS.
                // - This allows your SSR code to inject the correct class names into the rendered HTML,
                //    without including or compiling CSS into the server bundle.
              },
            },
          }),
          ...CSS_STYLES__RULE_USE_OPTIONS__WEBPACK_CONFIG_CHUNK,
        ],
      },
      // Pure CSS support without CSS Modules
      {
        // do NOT bundle in SSR mode, because they are not used during rendering on the server
        use: [resolveDependencyPath('null-loader')],
      },
    ],
  };
};

const SSR_SERVER_PROD__WEBPACK_CONFIG_FRAGMENT: Configuration = {
  mode: 'production',

  module: {
    rules: [
      generateSSRCssStylesRuleWebpackConfigFragment({
        mode: NODE_ENV.PRODUCTION,
      }),
    ],
  },
};

const SSR_SERVER_DEV__WEBPACK_CONFIG_FRAGMENT: Configuration = {
  mode: 'development',
  devtool: 'inline-source-map',

  module: {
    rules: [
      generateSSRCssStylesRuleWebpackConfigFragment({
        mode: NODE_ENV.DEVELOPMENT,
      }),
    ],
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

export default generateSsrServerEnvBasedConfig();
