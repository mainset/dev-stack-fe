import { defineConfig, globalIgnores } from 'eslint/config';

import { eslintCommonFragment } from './eslint.common.fragment.mjs';
import { eslintCommonJSFragment } from './eslint.commonjs.fragment.mjs';
import {
  eslintBrowserFragment,
  eslintNodeFragment,
} from './eslint.env.fragment.mjs';
import { eslintPrettierFragment } from './eslint.prettier.fragment.mjs';
import { eslintReactFragment } from './eslint.react.fragment.mjs';
import { eslintTestsFragment } from './eslint.tests.fragment.mjs';
import { eslintTypeScriptFragment } from './eslint.typescript.fragment.mjs';
import { eslintXoFragment } from './eslint.xo.fragment.mjs';

const ENV_FRAGMENTS = {
  browser: eslintBrowserFragment,
  node: eslintNodeFragment,
  universal: [...eslintBrowserFragment, ...eslintNodeFragment],
};

const eslintIgnoresFragment = defineConfig([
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

/**
 * The shared ESLint config, for the code a project has.
 *
 * @param {object} [options]
 * @param {'browser' | 'node' | 'universal'} [options.env] where the code runs:
 * its globals. `universal`: in both. Default: `browser`
 * @param {boolean} [options.react] the rules of React. Default: `true`
 */
const createEslintConfig = ({ env = 'browser', react = true } = {}) => {
  if (!Object.hasOwn(ENV_FRAGMENTS, env)) {
    throw new Error(
      `createEslintConfig: unknown env "${env}", expected one of: ${Object.keys(ENV_FRAGMENTS).join(', ')}`,
    );
  }

  return defineConfig([
    ...eslintCommonFragment,
    ...eslintXoFragment,
    // NOTE: after XO — see the fragments
    ...ENV_FRAGMENTS[env],
    ...eslintTypeScriptFragment,
    ...eslintCommonJSFragment,
    ...(react ? eslintReactFragment : []),
    ...eslintTestsFragment,
    ...eslintPrettierFragment,
    ...eslintIgnoresFragment,
  ]);
};

const eslintMainsetConfig = createEslintConfig();

export { createEslintConfig, eslintIgnoresFragment, eslintMainsetConfig };
