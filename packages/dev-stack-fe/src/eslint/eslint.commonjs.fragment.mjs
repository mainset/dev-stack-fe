import { defineConfig } from 'eslint/config';

const eslintCommonJSFragment = defineConfig([
  {
    // override: {eslint-config-xo} and {typescript-eslint} read every file as an
    // ES module, where `module` and `require` don't exist
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]);

export { eslintCommonJSFragment };
