import path from 'path';
import type { Configuration } from 'webpack';
import { merge } from 'webpack-merge';

import {
  COMMON_WEBAPP__WEBPACK_CONFIG_FRAGMENT,
  createPublicAssetsCopyPlugin,
} from './common-webapp.fragment.mjs';

const ssrPublicOutputPath = path.join(
  COMMON_WEBAPP__WEBPACK_CONFIG_FRAGMENT.output?.path || '',
  'public',
);

// The Web App half of an SSR app, written to {dist/public}, which the SSR server serves
const SSR_WEBAPP__WEBPACK_CONFIG_FRAGMENT: Configuration = merge(
  COMMON_WEBAPP__WEBPACK_CONFIG_FRAGMENT,
  {
    output: {
      path: ssrPublicOutputPath,
    },
    plugins: [createPublicAssetsCopyPlugin(ssrPublicOutputPath)],
  },
);

export { SSR_WEBAPP__WEBPACK_CONFIG_FRAGMENT };
