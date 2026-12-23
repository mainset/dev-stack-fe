# `ms-cli lint`

```bash
ms-cli lint              # JS / TS with ESLint, then SCSS with Stylelint
ms-cli lint --exec js    # ESLint only
ms-cli lint --exec css   # Stylelint only
ms-cli lint --fix        # and fix what can be fixed
```

| Option              | Meaning                              |
| ------------------- | ------------------------------------ |
| `-e, --exec <type>` | `js` or `css`. Default: both         |
| `--fix`             | Fix the problems the linters can fix |

Both linters run even when the first one finds problems, so one run shows them
all. A project without SCSS files passes.

ESLint and Stylelint are the project's own `devDependencies`. Their settings
come from `@mainset/dev-stack-fe`, in `eslint.config.mjs`:

```js
import {
  defineConfig,
  eslintMainsetConfig,
} from '@mainset/dev-stack-fe/eslint';

export default defineConfig([
  ...eslintMainsetConfig,
  // the project's own rules
]);
```

`ms-cli init --mode config` creates this file and `stylelint.config.mjs`.
