import { runtimePathById } from '@mainset/cli/runtime';
import type { Configuration } from 'webpack';

import {
  BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT,
  FONTS__RULE__WEBPACK_CONFIG_FRAGMENT,
  IMAGES__RULE__WEBPACK_CONFIG_FRAGMENTS,
} from './module-rules/index.mjs';

const COMMON__WEBPACK_CONFIG_FRAGMENT: Configuration = {
  output: {
    path: runtimePathById.dist,
  },
  module: {
    rules: [
      BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT,
      ...IMAGES__RULE__WEBPACK_CONFIG_FRAGMENTS,
      FONTS__RULE__WEBPACK_CONFIG_FRAGMENT,
    ],
  },
  resolve: {
    modules: ['node_modules'],
    extensions: [
      // Default for {extensions} key: https://webpack.js.org/configuration/resolve/#resolveloader
      '.js',
      '.mjs',
      '.json',
      // Extra / custom
      '.ts',
      '.tsx',
      '.jsx',
      '.mts',
    ],
    // NOTE: TypeScript names the file it will write in an ESM import:
    // `./page.js` for {page.ts}. A real {page.js} still comes first.
    extensionAlias: {
      '.js': ['.js', '.ts', '.tsx'],
      '.jsx': ['.jsx', '.tsx'],
      '.mjs': ['.mjs', '.mts'],
    },
  },
};

export { COMMON__WEBPACK_CONFIG_FRAGMENT };
