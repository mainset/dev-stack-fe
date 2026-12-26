import { NODE_ENV } from '@mainset/cli/runtime';
import type { Configuration } from 'webpack';

import { createWebappCssRule } from './module-rules/index.mjs';

const DEV__WEBPACK_CONFIG_FRAGMENT: Configuration = {
  mode: 'development',
  devtool: 'inline-source-map',
  output: {
    filename: 'js/[name].js',
    chunkFilename: 'js/[id].js',
  },
  module: { rules: [createWebappCssRule(NODE_ENV.DEVELOPMENT)] },
};

export { DEV__WEBPACK_CONFIG_FRAGMENT };
