import js from '@eslint/js';
import { defineConfig } from 'eslint/config';

const eslintCommonFragment = defineConfig([
  {
    files: ['**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    plugins: { js },
    extends: ['js/recommended'],
  },
]);

export { eslintCommonFragment };
