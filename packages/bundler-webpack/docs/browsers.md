# Browsers

Which browsers the built app runs in, and how to choose them.

Put the list into a `.browserslistrc` in the project's root. For browsers since 2021:

```
# .browserslistrc
chrome >= 90
edge >= 90
firefox >= 90
safari >= 14.1
ios_saf >= 14.5
```

There is no other setting. `browserslist` in `package.json` works the same, and so does either of them in a folder above, for example the root of a monorepo. The [query syntax](https://github.com/browserslist/browserslist#queries) is Browserslist's. `npx browserslist` prints the browsers a list means.

## Without a list

**The app needs a browser of 2020 or later:** Chrome 80, Edge 80, Firefox 74, Safari 13.1. Newer, if a dependency needs newer.

Each part of the output has its own answer:

| Part                                                                    | With a list               | Without a list                                                                                  |
| ----------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------- |
| Your code                                                               | compiled for the list     | compiled for IE 11, Chrome 60, Firefox 60, Safari 11.1, Edge 17                                 |
| webpack's own code around it                                            | written for the list      | arrow functions and `const`. With a dynamic `import()` also `?.`, which is what needs Chrome 80 |
| Dependencies                                                            | **never compiled**        | never compiled: as they were published                                                          |
| CSS, by the minifier (cssnano)                                          | keeps what the list needs | Browserslist's `defaults`                                                                       |
| CSS prefixes, if you [add Autoprefixer](./styles-and-assets.md#postcss) | for the list              | Browserslist's `defaults`                                                                       |
| Functions a browser lacks, as `Array.prototype.at`                      | **never added**           | never added                                                                                     |

So a list for old browsers is not enough for them: see [IE 11](#ie-11). Without a list your own code is bigger and slower than it has to be. Add one.

The server's code is compiled for the version of Node that runs the build. Build and run with the same version.

## Ready lists

### Current browsers

The smallest output:

```
# .browserslistrc
last 2 Chrome versions
last 2 ChromeAndroid versions
last 2 Edge versions
last 2 Firefox versions
last 2 Safari major versions
last 2 iOS major versions
```

`baseline widely available` is another good one: what every major browser has had for 30 months.

These lists move with time, with the version of the data in `node_modules`. `npx update-browserslist-db@latest` updates it.

### Different lists for development and production

```
# .browserslistrc
[production]
chrome >= 90
edge >= 90
firefox >= 90
safari >= 14.1
ios_saf >= 14.5

[development]
last 1 Chrome version
```

The section is chosen by `NODE_ENV`.

### IE 11

```
# .browserslistrc
ie 11
```

It makes your code and webpack's ES5. Two things are left to you: the dependencies and the missing functions. This config compiles the dependencies you name:

```js
// config/webpack.config.mjs
import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

// The dependencies whose published code is newer than ES5
const COMPILED_PACKAGES = /[\\/]node_modules[\\/](some-lib|another-lib)[\\/]/u;

const isBabelRule = (rule) => rule.test.test('file.ts');

const compileDependencies = (config) => ({
  ...config,
  module: {
    ...config.module,
    rules: config.module.rules.map((rule) =>
      isBabelRule(rule)
        ? {
            ...rule,
            exclude: (filePath) =>
              /node_modules/u.test(filePath) &&
              !COMPILED_PACKAGES.test(filePath),
          }
        : rule,
    ),
  },
});

export default generateEnvBasedWebpackConfig(
  {},
  { extend: { webapp: compileDependencies } },
);
```

For the missing functions, install `core-js` and import it first in the entry. webpack needs `Promise` for every dynamic `import()`, and IE 11 doesn't have it:

```ts
// src/index.ts
import 'core-js/stable';

import './app';
```

Check that the libraries you use still support IE 11. React does not since version 18.

## Compile a dependency

When one package is too new for your browsers, use the config above with that package in `COMPILED_PACKAGES`. It is compiled for your list, the same way as your code.

## Common mistakes

| You see                                                | Why                                                                      | What to do                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------ |
| `Unexpected token` or a blank page in an older browser | A dependency has newer syntax. The error names its file, `vendors…js`    | [Compile it](#compile-a-dependency), or raise the list |
| `….at is not a function`                               | A built-in function the browser lacks                                    | Add a polyfill, or don't use it                        |
| The output didn't change after you added the file      | It is not in the project or a folder above, or the dev server still runs | Move it, restart                                       |
| No prefixes in the CSS                                 | The list doesn't add them by itself                                      | [Add Autoprefixer](./styles-and-assets.md#postcss)     |
