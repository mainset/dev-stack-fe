import { defineConfig, globalIgnores } from 'eslint/config';

import { eslintCommonFragment } from './eslint.common.fragment.mjs';
import { eslintPrettierFragment } from './eslint.prettier.fragment.mjs';
import { eslintReactFragment } from './eslint.react.fragment.mjs';
import { eslintTestsFragment } from './eslint.tests.fragment.mjs';
import { eslintTypeScriptFragment } from './eslint.typescript.fragment.mjs';
import { eslintXoFragment } from './eslint.xo.fragment.mjs';

const eslintMainsetConfig = defineConfig([
  ...eslintCommonFragment,
  ...eslintXoFragment,
  // NOTE: after XO — see the fragment
  ...eslintTypeScriptFragment,
  ...eslintReactFragment,
  ...eslintTestsFragment,
  ...eslintPrettierFragment,
  globalIgnores([
    '**/node_modules/**/*',
    '**/dist/**/*',
    // Test reports (`ms-cli test`)
    '**/coverage/**/*',
    '**/playwright-report/**/*',
    '**/test-results/**/*',
    // Module Federation's generated types of a host's remotes
    '**/@mf-types/**/*',
  ]),
]);

export { eslintMainsetConfig };
