import { defineConfig } from 'eslint/config';
import globals from 'globals';

const ENV_FILES = ['**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'];

const eslintBrowserFragment = defineConfig([
  {
    files: ENV_FILES,
    languageOptions: { globals: globals.browser },
  },
  {
    rules: {
      // override: {eslint-config-xo} asks for `Object.hasOwn`, which is ES2022.
      // The code of a web app has ES2021 ({tsconfig.bundler.json}, {lib})
      'prefer-object-has-own': 'off',
    },
  },
]);

const eslintNodeFragment = defineConfig([
  {
    files: ENV_FILES,
    languageOptions: { globals: globals.node },
  },
]);

export { eslintBrowserFragment, eslintNodeFragment };
