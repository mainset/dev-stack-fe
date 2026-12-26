# Runtime API

Everything you can import from the package, for your configs, scripts and tools.

```js
// scripts/print-paths.mjs
import { runtimePathById } from '@mainset/cli/runtime';

console.log(runtimePathById.dist);
```

## Entries

| Import                          | What it has                                                                                                                                       | Where it is explained                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `@mainset/cli/runtime`          | Paths, constants and package lookup                                                                                                               | This page                              |
| `@mainset/cli/ssr-server`       | `readHtmlTemplate`, `renderHtmlTemplate`; types `SSRConfigParams`, `SSRRenderParams`, `SSRRenderResult`, `SSRRenderCookie`, `HtmlTemplateContent` | [Server rendering](./ssr-server.md)    |
| `@mainset/cli/test`             | Vitest's API: `describe`, `it`, `expect`, `vi` and the rest                                                                                       | [Write a test](./test.md#write-a-test) |
| `@mainset/cli/vitest`           | `vitestMainsetConfig` (also the default export), and Vitest's `defineConfig` and `mergeConfig`                                                    | [Settings](./test.md#settings)         |
| `@mainset/cli/e2e`              | Playwright's API: `test`, `expect` and the rest                                                                                                   | [e2e tests](./test.md#e2e-tests)       |
| `@mainset/cli/playwright`       | `playwrightMainsetConfig` (also the default export), and Playwright's `defineConfig`                                                              | [e2e tests](./test.md#e2e-tests)       |
| `@mainset/cli/process-env-type` | Types only: `process.env.NODE_ENV`, and the type `ProcessEnvBase`                                                                                 | [Types](./environment.md#types)        |
| `@mainset/cli/package.json`     | The package's own `package.json`                                                                                                                  |                                        |

All of them are ES modules.

## Paths and constants

### runtimePathById

Absolute paths. `root` is the folder the command was started in, not the folder of the file that imports it.

| Field      | Path                                                  |
| ---------- | ----------------------------------------------------- |
| `root`     | The current folder                                    |
| `dist`     | `<root>/dist`                                         |
| `config`   | `<root>/config`                                       |
| `src`      | `<root>/src`                                          |
| `msCLISrc` | The CLI's own `runtime` folder. For the CLI's own use |

### NODE_ENV and NodeEnv

`NODE_ENV` is `{ DEVELOPMENT: 'development', PRODUCTION: 'production' }`. The type `NodeEnv` is `'development' | 'production'`.

```ts
// config/is-development.mts
import { NODE_ENV } from '@mainset/cli/runtime';

export const isDevelopment = process.env.NODE_ENV === NODE_ENV.DEVELOPMENT;
```

## Functions

| Function                                                                    | Returns          | Meaning                                                                                                                                                      |
| --------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `parseCliOptions(options)`                                                  | object           | The options your script was started with. Unknown ones are ignored                                                                                           |
| `getActiveProxyRules(proxyConfigByPath)`                                    | rule[]           | The [proxy rules](./proxy.md) with a `target` or a `router`. Warns about the others                                                                          |
| `findPackagePath(packageName, fromPath?)`                                   | `string \| null` | The real folder of an installed package, looked for as Node does: in `node_modules` of `fromPath` and of every folder above. Default: `runtimePathById.root` |
| `resolveHostPackagePath(hostPackageName)`                                   | `string`         | The same, from the project. Throws `"…" is not installed` when it is missing                                                                                 |
| `resolvePackageBinPath(packagePath, binName)`                               | `string`         | The JavaScript file behind a package's command. Throws when the package has no such command                                                                  |
| `resolveModuleFromPackage(packagePath, moduleName)`                         | `string`         | The file that `require(moduleName)` gives inside that package. Throws when it is not found                                                                   |
| `resolveHostPackageNodeModulesPath(hostPackageName, dependencyPackageName)` | `string`         | The folder of a dependency of a package, or its entry file when only the CLI can reach it                                                                    |
| `resolveHostPackageBinForCLICommandPath(hostPackageName, cliCommandName)`   | `string`         | The real path of a launcher in `node_modules/.bin`, the package's own or the project's. Throws when there is none                                            |

## Recipes

### Read the options of your own script

```js
// scripts/make-report.mjs
import { parseCliOptions } from '@mainset/cli/runtime';

const { outputPath = './report.json', verbose } = parseCliOptions([
  { commanderFlags: '--outputPath <path>', description: 'Where to write it' },
  { commanderFlags: '--verbose' },
]);

console.log({ outputPath, verbose });
```

```bash
node scripts/make-report.mjs --outputPath ./out.json --verbose
```

`commanderFlags` is written as in [commander](https://github.com/tj/commander.js#options). `--help` lists the options with their `description`.

### Run a tool with no shell

```js
// scripts/run-eslint.mjs
import {
  resolveHostPackagePath,
  resolvePackageBinPath,
} from '@mainset/cli/runtime';
import { spawnSync } from 'node:child_process';

const eslintPath = resolvePackageBinPath(
  resolveHostPackagePath('eslint'),
  'eslint',
);

const { status } = spawnSync(process.execPath, [eslintPath, 'src'], {
  stdio: 'inherit',
});

process.exit(status ?? 1);
```

Node runs the file itself, so arguments with spaces work, on Windows too.
