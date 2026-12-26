import { runtimePathById } from '@mainset/cli/runtime';
import type { Configuration } from 'webpack';
import { merge } from 'webpack-merge';

import {
  COMMON_WEBAPP__WEBPACK_CONFIG_FRAGMENT,
  createPublicAssetsCopyPlugin,
} from './common-webapp.fragment.mjs';

// A client-rendered app, written to {dist}
const CSR_WEBAPP__WEBPACK_CONFIG_FRAGMENT: Configuration = merge(
  COMMON_WEBAPP__WEBPACK_CONFIG_FRAGMENT,
  {
    plugins: [createPublicAssetsCopyPlugin(runtimePathById.dist)],
  },
);

export { CSR_WEBAPP__WEBPACK_CONFIG_FRAGMENT };
