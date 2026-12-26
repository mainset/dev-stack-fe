# Upgrading

What to do when you move to a new version, and which workarounds in your project it makes unnecessary.

Before 1.0, a range like `^0.9.0` takes 0.9 only: you choose when to move to 0.10. Upgrade the packages together:

```bash
npm install -D @mainset/cli@latest @mainset/dev-stack-fe@latest @mainset/bundler-webpack@latest
```

## cli 0.10, bundler-webpack 0.7, builder-rslib 0.5, dev-stack-fe 0.4, toolkit-js 0.3

### What behaves differently

| Package         | Change                                                                                                                                    | What to do                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| cli             | `web-app --exec serve-static` no longer restarts when files change. A server that crashes exits with code 1                               | In a container: nothing, it now restarts. While developing: add `--watch`                                     |
| cli             | A wrong value of an option, or a `--config` file that doesn't exist, is an error                                                          | Fix the command it names                                                                                      |
| cli             | A server listens on the environment variable `PORT` when its config has no `listenPort`                                                   | Set `listenPort` if `PORT` means something else in your environment                                           |
| cli             | A proxy rule without a `target` is off, with a warning                                                                                    | Remove the code that left the rule out                                                                        |
| cli             | Servers send no `X-Powered-By` header                                                                                                     | Nothing                                                                                                       |
| cli             | Without `serveStatics`, the SSR server serves `dist/public`. It was all of `dist`, with the server's own code in `dist/private`           | Nothing, unless a page uses files outside `dist/public`                                                       |
| cli             | `source-code --exec compile` with a config that has `noEmit` only checks the types, and says so. It emptied `dist`                        | `--exec check`                                                                                                |
| cli             | A proxy rule with `ws: true` works from the first connection. It waited for the first page request                                        | Nothing                                                                                                       |
| cli             | The SSR dev server stopped with `kill` also stops the type workers of Module Federation. They stayed                                      | Nothing                                                                                                       |
| bundler-webpack | The CSR dev server serves the build and `public/` only, not the whole project folder                                                      | Move files you opened by their path to `public/`                                                              |
| bundler-webpack | A project with a `.browserslistrc` is compiled for those browsers                                                                         | Check that the file says what you support. Without one nothing changes                                        |
| bundler-webpack | JS and CSS files are named after their own content                                                                                        | Nothing, unless something expects the old names                                                               |
| bundler-webpack | A project's rule of the type `asset` gives the browser's URLs in the server's markup too. It gave `file:///…`                             | Remove your own `generator` for it                                                                            |
| bundler-webpack | A host tries a remote that failed again, with the next `import()`. Its server answered 500 until a restart, also when the remote was back | Give the `import()` a [fallback](../packages/bundler-webpack/docs/module-federation.md#when-a-remote-is-down) |
| bundler-webpack | `DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK` no longer moves the types a remote publishes: hosts could not find them                     | Nothing                                                                                                       |
| cli             | In tests, an import of `*.source.svg` gives the SVG's markup, as in the builds. It was a `data:` URL                                      | Nothing                                                                                                       |
| builder-rslib   | The `web` and `react` presets compile for the browsers of the project's `.browserslistrc`                                                 | The same                                                                                                      |
| builder-rslib   | An import of `*.source.svg` gives the SVG's markup, as its type says. It was a URL                                                        | Rename the file to `*.svg` where you want a URL                                                               |
| builder-rslib   | The hash in the class names of CSS Modules has the package's name in it: two packages could have the same names                           | Nothing, unless something outside the package uses the names                                                  |
| builder-rslib   | A second entry with styles gets `css/<entry>.css`. It stopped the build, or took `css/main.css` when `index` had no styles                | Check the path in `exports`                                                                                   |
| builder-rslib   | `--bundless` keeps the folders of `src` in `dist/esm` and `dist/cjs`, also when no file is directly in `src`                              | Check `exports`, if your package has no such file                                                             |
| toolkit-js      | `merge` replaces a `Date`, a `RegExp` or a class instance. It used to turn them into plain objects                                        | Nothing                                                                                                       |
| toolkit-js      | `set` and `merge` ignore keys that lead to a prototype                                                                                    | Nothing                                                                                                       |
| dev-stack-fe    | `prefer-object-has-own` is off for browser code, `*.cjs` files are read as CommonJS                                                       | Remove your own overrides of the same                                                                         |
| dev-stack-fe    | `react/react-in-jsx-scope` is off: JSX needs no `import React` with these builders                                                        | Remove your own override                                                                                      |
| dev-stack-fe    | `tsconfig--esm` and `tsconfig--type-only` leave out every `*.config.*` at the root, not only Vitest's                                     | Nothing                                                                                                       |

### What you can delete

| In your project                                                                         | Use                                                                                              |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `tsc --noEmit` for a type check                                                         | [`ms-cli source-code --exec check`](../packages/cli/docs/source-code.md)                         |
| Reading `server.html` and replacing the root element by hand in `ssr-server.config.mts` | [`readHtmlTemplate`, `renderHtmlTemplate`](../packages/cli/docs/ssr-server.md)                   |
| `listenPort: Number(process.env.PORT) \|\| 3000`                                        | Nothing: it is the default                                                                       |
| Starting `ssr-server.mjs` with `node` to avoid the watch mode                           | [`ms-cli web-app --exec serve-static`](../packages/cli/docs/production.md)                       |
| `Array.isArray(config) ? [mergeWebpackConfig(config[0], …), …] : …`                     | [`extend`](../packages/bundler-webpack/docs/configuration.md)                                    |
| Four `generateModuleFederation…` calls merged by hand                                   | [`generateModuleFederationWebpackConfig`](../packages/bundler-webpack/docs/module-federation.md) |
| A filter for the remotes without an `ssrServerEntry`                                    | `browserOnly: true` on the remote                                                                |
| `historyApiFallback: { index: … }` for a public path                                    | Nothing: it follows `output.publicPath`                                                          |
| A plugin around webpack's `DefinePlugin`                                                | [`BuildConstantsPlugin`](../packages/bundler-webpack/docs/plugins.md)                            |
| A script that reads `.browserslistrc` for `overrideBrowserslist`                        | Nothing: the file is read                                                                        |
| `lib: config.lib.filter(({ format }) => format === 'esm')`                              | [`formats: ['esm']`](../packages/builder-rslib/docs/configuration.md)                            |
| The preset's list of files, repeated to leave some out                                  | [`exclude: ['**/*.html']`](../packages/builder-rslib/docs/configuration.md)                      |
| ESLint overrides for Node: globals, the React version                                   | [`createEslintConfig({ env: 'node', react: false })`](../packages/dev-stack-fe/docs/eslint.md)   |
| `'require-unicode-regexp': 'off'`                                                       | Nothing, once each regular expression has the `u` flag: `/a/u`                                   |
