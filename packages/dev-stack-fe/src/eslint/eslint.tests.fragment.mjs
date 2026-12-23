import { defineConfig } from 'eslint/config';

const eslintTestsFragment = defineConfig([
  {
    // NOTE: e2e tests check a running product by its address, whichever code
    // it runs — so their folder can move to a repository of its own
    files: ['**/e2e/**/*.{js,mjs,ts,mts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)(src|dist)/',
              message:
                'An e2e test uses the running product, not its code: move the test to __tests__, or the helper to the e2e folder.',
            },
          ],
        },
      ],
    },
  },
]);

export { eslintTestsFragment };
