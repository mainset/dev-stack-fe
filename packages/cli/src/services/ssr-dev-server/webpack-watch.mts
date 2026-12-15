// Compiles the app in watch mode through webpack's Node API, in this process,
// and says when a build starts and when its files are all written.
//
// NOTE: why not {webpack --watch} in a child process, as `build` still does:
// a separate process only shows its progress through the files it writes, so
// everything downstream had to guess — watch the output folder, wait for it
// to settle, reject a half-written bundle, retry after the next write. The
// compiler's own hooks say it outright: {invalid} as soon as a source file
// changes, and the watch callback once every file of the build is emitted.
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { pathToFileURL } from 'url';

import { runtimePathById } from '../../runtime/index.mjs';

// The part of webpack's Node API used here, typed locally: the CLI doesn't
// depend on webpack, the app's @mainset/bundler-webpack brings it.
interface WebpackStatsJson {
  errors?: { message: string }[];
}

interface WebpackStats {
  hash?: string;
  hasErrors(): boolean;
  toString(options?: unknown): string;
  toJson(options?: unknown): WebpackStatsJson;
}

interface WebpackCompilerOptions {
  stats?: unknown;
  watchOptions?: unknown;
}

interface WebpackCompiler {
  options: WebpackCompilerOptions;
  // NOTE: set on a MultiCompiler (an array config): one per configuration
  compilers?: { options: WebpackCompilerOptions }[];
  hooks: { invalid: { tap(name: string, callback: () => void): void } };
  watch(
    watchOptions: unknown,
    handler: (error: Error | null, stats?: WebpackStats) => void,
  ): unknown;
}

type Webpack = (config: unknown) => WebpackCompiler;

type WebpackBuildResult =
  { status: 'built'; hash: string } | { status: 'failed'; message: string };

interface WatchWebpackBuildHandlers {
  /** A source file changed: a build is about to start. */
  onInvalid: () => void;
  /** A build finished, every file written. */
  onDone: (result: WebpackBuildResult) => void;
}

const PLUGIN_NAME = 'MainsetSSRDevServer';

// NOTE: the copy @mainset/bundler-webpack depends on — the one its configs and
// plugins are written against, and the one its `webpack` bin (used by
// `build`) runs. Found by walking up from the app, as Node's resolution does:
// the package can be hoisted to a monorepo's root.
function resolveBundlerWebpackPath(): string {
  const bundlerPackageName = '@mainset/bundler-webpack';

  for (
    let directory = runtimePathById.root;
    ;
    directory = path.dirname(directory)
  ) {
    const bundlerPackageJsonPath = path.join(
      directory,
      'node_modules',
      bundlerPackageName,
      'package.json',
    );

    if (fs.existsSync(bundlerPackageJsonPath)) {
      // NOTE: real path — under pnpm, webpack sits next to the package's
      // real folder, not next to the symlink
      return createRequire(fs.realpathSync(bundlerPackageJsonPath)).resolve(
        'webpack',
      );
    }

    if (path.dirname(directory) === directory) {
      throw new Error(
        `[mainset cli][ssr-dev-server] ${bundlerPackageName} is not installed: the SSR dev server compiles with its webpack.`,
      );
    }
  }
}

// NOTE: what webpack-cli accepts as a config module: an object, an array, a
// function of (env, argv), or a promise of any of them.
async function loadWebpackConfig(webpackConfigPath: string): Promise<unknown> {
  const env = { WEBPACK_WATCH: true };
  const argv = { env, watch: true };

  const resolveConfig = async (config: unknown): Promise<unknown> =>
    typeof config === 'function' ? config(env, argv) : config;

  const config = await resolveConfig(
    await (
      await import(pathToFileURL(webpackConfigPath).href)
    ).default,
  );

  return Array.isArray(config)
    ? Promise.all(config.map(resolveConfig))
    : config;
}

// NOTE: as {webpack --watch} reads it — colors unless NO_COLOR, or when
// output is piped (pnpm --parallel), only with FORCE_COLOR
const isColorSupported = () =>
  !('NO_COLOR' in process.env) &&
  (('FORCE_COLOR' in process.env && process.env.FORCE_COLOR !== '0') ||
    Boolean(process.stdout.isTTY));

// NOTE: each configuration's own {stats} option, as webpack-cli prints them
function normalizeStatsOptions(statsOptions: unknown, colors: boolean) {
  if (typeof statsOptions === 'string') {
    return { preset: statsOptions, colors };
  }

  if (typeof statsOptions === 'boolean') {
    return { preset: statsOptions ? 'normal' : 'none', colors };
  }

  return { colors, ...(statsOptions as object | undefined) };
}

function printStats(compiler: WebpackCompiler, stats: WebpackStats) {
  const colors = isColorSupported();

  const output = stats.toString(
    compiler.compilers
      ? {
          children: compiler.compilers.map(({ options }) =>
            normalizeStatsOptions(options.stats, colors),
          ),
        }
      : normalizeStatsOptions(compiler.options.stats, colors),
  );

  if (output) {
    process.stdout.write(`${output}\n`);
  }
}

// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_REGEX = /\x1b\[[0-9;]*m/gu;

// For the browser's console: the terminal already has the whole report.
function summarizeErrors(stats: WebpackStats): string {
  const errors = stats.toJson({ all: false, errors: true }).errors ?? [];
  const [firstError] = errors;
  const moreErrors =
    errors.length > 1 ? `\n(and ${errors.length - 1} more)` : '';

  return firstError
    ? `${firstError.message.replace(ANSI_ESCAPE_REGEX, '')}${moreErrors}`
    : 'The build failed.';
}

async function watchWebpackBuild(
  webpackConfigPath: string,
  { onInvalid, onDone }: WatchWebpackBuildHandlers,
) {
  const webpack: Webpack = (
    await import(pathToFileURL(resolveBundlerWebpackPath()).href)
  ).default;

  const compiler = webpack(await loadWebpackConfig(webpackConfigPath));

  compiler.hooks.invalid.tap(PLUGIN_NAME, onInvalid);

  compiler.watch(
    compiler.compilers
      ? compiler.compilers.map(({ options }) => options.watchOptions)
      : compiler.options.watchOptions,
    (error, stats) => {
      // NOTE: an error here is webpack's own (a broken config, a crashed
      // plugin), not the app's: the build has no stats
      if (error || !stats) {
        console.error(
          '[mainset cli][ssr-dev-server] webpack failed:',
          error ?? 'no stats',
        );
        onDone({
          status: 'failed',
          message: error?.message ?? 'webpack failed',
        });

        return;
      }

      printStats(compiler, stats);

      onDone(
        stats.hasErrors()
          ? { status: 'failed', message: summarizeErrors(stats) }
          : // NOTE: a MultiCompiler's hash joins every compilation's
            { status: 'built', hash: stats.hash ?? String(Date.now()) },
      );
    },
  );
}

export { watchWebpackBuild };
export type { WebpackBuildResult };
