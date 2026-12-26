import { fileURLToPath } from 'url';

const stylelintConfigStandardScss = fileURLToPath(
  import.meta.resolve('stylelint-config-standard-scss'),
);

const stylelintDeclarationStrictValue = fileURLToPath(
  import.meta.resolve('stylelint-declaration-strict-value'),
);

/** @type {import('stylelint').Config} */
const mainsetStylelintConfig = {
  extends: [stylelintConfigStandardScss],

  plugins: [stylelintDeclarationStrictValue],

  rules: {
    'declaration-no-important': true,
    'max-nesting-depth': 3,

    // https://github.com/AndyOGo/stylelint-declaration-strict-value?tab=readme-ov-file#primary-options
    'scale-unlimited/declaration-strict-value': [
      [
        // Passing a regex will lint the variable usage for all matching properties
        '/color$/',
      ],
      {
        // NOTE: the standard config accepts only {currentcolor}; the other
        // spelling is for projects that turned its {value-keyword-case} off
        ignoreValues: [
          'inherit',
          'transparent',
          'currentcolor',
          'currentColor',
          'none',
        ],
        // Optionally allow CSS custom properties (CSS variables)
        // allowCustomProperties: true,
      },
    ],
  },
};

export { mainsetStylelintConfig };
export default mainsetStylelintConfig;
