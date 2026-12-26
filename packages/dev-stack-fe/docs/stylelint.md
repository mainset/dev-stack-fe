# Stylelint

Shared Stylelint rules for SCSS: the standard ones, plus limits on nesting, `!important` and colors written by hand.

```js
// stylelint.config.mjs
export { default } from '@mainset/dev-stack-fe/stylelint';
```

To run Stylelint: [`ms-cli lint`](../../cli/docs/lint.md), or `npx stylelint "**/*.scss"`.

The config has two exports, both the same object: `mainsetStylelintConfig` and the default one.

## The rules

The config extends [`stylelint-config-standard-scss`](https://github.com/stylelint-scss/stylelint-config-standard-scss) and adds three rules:

| Rule                                       | Value        | What it means                                                                                                       |
| ------------------------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------- |
| `declaration-no-important`                 | `true`       | No `!important`                                                                                                     |
| `max-nesting-depth`                        | `3`          | At most three rules nested in a rule                                                                                |
| `scale-unlimited/declaration-strict-value` | `'/color$/'` | A property whose name ends with `color` takes a variable, a function or one of the values below, no `#fff` or `red` |

The values allowed for colors: `inherit`, `transparent`, `none`, `currentcolor` (in small letters: the standard config wants keywords so).

```scss
.card {
  color: var(--text-color); // a CSS variable
  background-color: $surface; // a SCSS variable
  border-color: rgb(0 0 0 / 10%); // a function
}
```

Colors in other properties, such as `background`, `border` or `fill`, are not checked, and neither are the custom properties that define them (`--text-color: #123`). To check more, see [the recipe](#check-more-properties-for-colors).

From the standard config, the rules you meet first: names in kebab-case (classes, variables, mixins, keyframes, custom properties), an empty line before a rule and before a comment, `0` without a unit, `rgb(0 0 0 / 50%)` instead of `rgba(0, 0, 0, 0.5)`. `--fix` corrects most of them, but not the names.

## Add or change rules

Spread the shared `rules` first. Without `...mainsetStylelintConfig.rules` the three rules above are gone:

```js
// stylelint.config.mjs
import { mainsetStylelintConfig } from '@mainset/dev-stack-fe/stylelint';

/** @type {import('stylelint').Config} */
export default {
  ...mainsetStylelintConfig,
  rules: {
    ...mainsetStylelintConfig.rules,
    'max-nesting-depth': 4,
  },
};
```

Or let Stylelint merge them:

```js
// stylelint.config.mjs
/** @type {import('stylelint').Config} */
export default {
  extends: ['@mainset/dev-stack-fe/stylelint'],
  rules: {
    'max-nesting-depth': 4,
  },
};
```

Your value of a rule replaces the shared one with all its options. Repeat the options you want to keep.

## Recipes

### BEM class names

`&__title` and `&--big` inside `.card` pass with no change: Stylelint checks only the class names that are written in full. To allow `.card__title--big` in full too:

```js
// stylelint.config.mjs
import { mainsetStylelintConfig } from '@mainset/dev-stack-fe/stylelint';

/** @type {import('stylelint').Config} */
export default {
  ...mainsetStylelintConfig,
  rules: {
    ...mainsetStylelintConfig.rules,
    // `.card`, `.card__title`, `.card--big`, `.card__title--big`
    'selector-class-pattern': [
      '^[a-z][a-z0-9]*(-[a-z0-9]+)*(__[a-z0-9]+(-[a-z0-9]+)*)?(--[a-z0-9]+(-[a-z0-9]+)*)?$',
      { message: (name) => `Expected "${name}" to be a BEM class name` },
    ],
  },
};
```

### CSS Modules

This allows `styles.cardTitle` instead of `styles['card-title']`, and the syntax that only CSS Modules have (`composes`, `:global`, `:export`), in `*.module.scss` files only:

```js
// stylelint.config.mjs
import { mainsetStylelintConfig } from '@mainset/dev-stack-fe/stylelint';

/** @type {import('stylelint').Config} */
export default {
  ...mainsetStylelintConfig,
  overrides: [
    {
      files: ['**/*.module.scss'],
      rules: {
        'selector-class-pattern': '^[a-z][a-zA-Z0-9]*$',
        'selector-pseudo-class-no-unknown': [
          true,
          { ignorePseudoClasses: ['global', 'local', 'export', 'import'] },
        ],
        'property-no-unknown': [
          true,
          {
            ignoreProperties: ['composes'],
            ignoreSelectors: [':export', '/^:import/'],
          },
        ],
      },
    },
  ],
};
```

A class inside `:global()` has to match the pattern too. To keep kebab-case, leave `selector-class-pattern` out.

### Half steps in custom properties

For a scale such as `--space-0_5`, `--space-1`, `--space-1_5`:

```js
// stylelint.config.mjs
import { mainsetStylelintConfig } from '@mainset/dev-stack-fe/stylelint';

/** @type {import('stylelint').Config} */
export default {
  ...mainsetStylelintConfig,
  rules: {
    ...mainsetStylelintConfig.rules,
    // kebab-case, and `_5` after a number at the end
    'custom-property-pattern': '^[a-z][a-z0-9]*(-[a-z0-9]+)*(-[0-9]+_5)?$',
  },
};
```

The pattern is for the name without its `--`. `--space_5` and `--space-0_4` stay errors.

### Check more properties for colors

```js
// stylelint.config.mjs
import { mainsetStylelintConfig } from '@mainset/dev-stack-fe/stylelint';

/** @type {import('stylelint').Config} */
export default {
  ...mainsetStylelintConfig,
  rules: {
    ...mainsetStylelintConfig.rules,
    'scale-unlimited/declaration-strict-value': [
      ['/color$/', 'fill', 'stroke'],
      {
        ignoreValues: ['inherit', 'transparent', 'currentcolor', 'none'],
      },
    ],
  },
};
```

### Skip files

Stylelint skips `node_modules` only. To skip built or generated styles:

```js
// stylelint.config.mjs
import { mainsetStylelintConfig } from '@mainset/dev-stack-fe/stylelint';

/** @type {import('stylelint').Config} */
export default {
  ...mainsetStylelintConfig,
  ignoreFiles: ['**/dist/**', '**/generated/**'],
};
```

## Common mistakes

| You see                                                         | Why                                                         | What to do                                                                        |
| --------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `!important` or `#fff` pass                                     | Your `rules` replaced the shared ones                       | Add `...mainsetStylelintConfig.rules`                                             |
| `No files matching the pattern "**/*.scss" were found`          | The project has no SCSS                                     | `ms-cli lint` passes such a project. With Stylelint itself: `--allow-empty-input` |
| `Expected variable, function or keyword for "unset" of "color"` | `unset` and `initial` are not in the list of allowed values | Use `inherit`, or add them to `ignoreValues`                                      |
