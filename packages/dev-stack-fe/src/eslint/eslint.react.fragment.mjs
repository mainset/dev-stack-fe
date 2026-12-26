import { fixupConfigRules } from '@eslint/compat';
import pluginReact from 'eslint-plugin-react';
import { defineConfig } from 'eslint/config';

// TODO: drop fixupConfigRules once eslint-plugin-react supports ESLint 10
// (7.37.5 doesn't: its rules still call context.getFilename() & co., which
// ESLint 10 removed — "contextOrFilename.getFilename is not a function").
const [reactRecommended] = fixupConfigRules(
  pluginReact.configs.flat.recommended,
);

const eslintReactFragment = defineConfig([
  // NOTE: the plugin for every file, so a project can set a `react/…` rule
  // without naming {files}
  { plugins: reactRecommended.plugins },
  {
    // NOTE: JavaScript and TypeScript only: the rules crash on the other files
    // ESLint reads ({eslint-config-xo} adds JSON5)
    files: ['**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    extends: [reactRecommended],
    rules: {
      // override: {eslint-plugin-react} JSX compiles without {React} in scope:
      // {jsx: react-jsx} in the tsconfigs, and in both builders
      'react/react-in-jsx-scope': 'off',
    },
  },
  {
    // NOTE: the version-dependent rules follow the project's own `react` —
    // without it, the plugin warns on every run and assumes the latest.
    settings: { react: { version: 'detect' } },
  },
]);

export { eslintReactFragment };
