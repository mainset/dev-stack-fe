import { Command, Option } from 'commander';
import path from 'path';

import { initDotenv } from '../dotenv-config.mjs';
import { runtimePathById } from '../runtime/index.mjs';
import { startSSRDevServer } from '../services/ssr-dev-server/index.mjs';
import {
  initProcessCatchErrorLogger,
  startNodeScript,
} from '../utils/index.mjs';
import type { ServeMode } from './process-runner-chunks/index.mjs';
import {
  SERVE_MODES,
  execImmediatePurgeDist,
  execImmediateWebpackBuild,
  getWebpackCLICommandPath,
  getWebpackPresetConfigPath,
  runStreamingWebpackDevServer,
} from './process-runner-chunks/index.mjs';
import { resolveConfigPath } from './resolve-config-path.mjs';

const WEB_APP_EXEC_TYPES = ['build', 'serve', 'serve-static'] as const;

interface WebAppOptions {
  exec: (typeof WEB_APP_EXEC_TYPES)[number];
  config?: string;
  serveMode: ServeMode;
  inspect?: boolean | string;
  watch: boolean;
  open: boolean;
}

// NOTE: @mainset/cli's own servers, each a script started in a process
const getServicePath = (servicePath: string) =>
  path.resolve(runtimePathById.msCLISrc, '../services', servicePath);

const SSR_SERVER_ENTRY_PATH = getServicePath('ssr-server/ssr-server.mjs');

// NOTE: the app's `config/ssr-server.config.mts`, as the build wrote it
const SSR_SERVER_COMPILED_CONFIG_PATH = path.join(
  runtimePathById.dist,
  'private/ssr-server.config.mjs',
);

const resolveWebpackConfigPath = (
  { config }: WebAppOptions,
  presetName: Parameters<typeof getWebpackPresetConfigPath>[0],
) =>
  resolveConfigPath({
    customPath: config,
    projectPaths: ['./config/webpack.config.mjs'],
    getPresetPath: () => getWebpackPresetConfigPath(presetName),
  });

function buildWebApp(options: WebAppOptions) {
  const { serveMode } = options;

  // NOTE: both before the purge: with webpack or the config missing, the last
  // build stays
  const webpackCLICommandPath = getWebpackCLICommandPath();
  const configPath = resolveWebpackConfigPath(options, `webapp.${serveMode}`);

  execImmediatePurgeDist();
  execImmediateWebpackBuild({ webpackCLICommandPath, configPath, serveMode });

  console.log(`\n✅ ${serveMode.toUpperCase()} Build completed successfully\n`);
}

async function serveWebApp(options: WebAppOptions) {
  if (options.serveMode === 'csr') {
    runStreamingWebpackDevServer({
      webpackCLICommandPath: getWebpackCLICommandPath(),
      configPath: resolveWebpackConfigPath(options, 'dev-server.csr'),
      open: options.open,
    });

    return;
  }

  // NOTE: one process compiles the app and runs its server: see
  // services/ssr-dev-server (why not {webpack --watch} plus
  // {node --watch}: there, nothing knew when a build was done).
  process.env.MS_CLI__WEBPACK_SERVE_MODE = 'ssr';

  await startSSRDevServer({
    webpackConfigPath: resolveWebpackConfigPath(options, 'webapp.ssr'),
    ssrServerEntryPath: SSR_SERVER_ENTRY_PATH,
    ssrServerConfigPath: SSR_SERVER_COMPILED_CONFIG_PATH,
    ...(options.inspect !== undefined && { inspect: options.inspect }),
  });
}

function serveStaticWebApp({ config, serveMode, watch }: WebAppOptions) {
  // NOTE: only when asked. {node --watch} outlives a server that crashed and
  // waits for a file to change: a container never exited, so nothing started
  // it again.
  const nodeArgs = watch ? ['--watch'] : [];

  if (serveMode === 'ssr') {
    startNodeScript(
      SSR_SERVER_ENTRY_PATH,
      ['--ssrServerConfig', SSR_SERVER_COMPILED_CONFIG_PATH],
      { nodeArgs },
    );

    return;
  }

  startNodeScript(
    getServicePath('serve-static/serve-static.mjs'),
    [
      '--serveStaticConfig',
      resolveConfigPath({
        customPath: config,
        projectPaths: [
          './config/serve-static.config.mjs',
          './config/serve-static.config.json',
        ],
        getPresetPath: () =>
          getServicePath('express-base-app/express-base-app.config.json'),
      }),
    ],
    { nodeArgs },
  );
}

const WEB_APP_RUN__BY_EXEC_TYPE = {
  build: buildWebApp,
  serve: serveWebApp,
  'serve-static': serveStaticWebApp,
} as const;

function registerWebAppCommand(program: Command) {
  program
    .command('web-app')
    .description('Build or serve a web app')
    .addOption(
      new Option('-e, --exec <type>', 'Execution mode')
        .choices(WEB_APP_EXEC_TYPES)
        .makeOptionMandatory(),
    )
    .option(
      '-c, --config <path>',
      'Path to a config file: webpack (default: ./config/webpack.config.mjs) or, for serve-static in csr mode, the static server (default: ./config/serve-static.config.{mjs,json})',
    )
    .addOption(
      new Option(
        '--serveMode <mode>',
        'Where pages are rendered: on the server or in the browser',
      )
        .choices(SERVE_MODES)
        .default('ssr'),
    )
    .option(
      '--inspect [address]',
      'Serve, SSR mode: debug the SSR render code at [host:]port, as node --inspect (default: 127.0.0.1:9229)',
    )
    .option(
      '--watch',
      'Serve-static: start the server again when its files change',
      false,
    )
    .option('--no-open', 'Serve, CSR mode: do not open the browser')
    .action(async (options: WebAppOptions) => {
      const { exec } = options;

      console.log(`\n🏗️  [mainset cli] web-app: ${exec}`);

      try {
        // !IMPORTANT: Load environment variables from .env file ONLY when we are compiling Web Applications
        // as it logs {missing .env file} console error during {source-code} / {node-sourcer} compilation
        initDotenv();

        await WEB_APP_RUN__BY_EXEC_TYPE[exec](options);
      } catch (error) {
        initProcessCatchErrorLogger('web-app', error, exec);
      }
    });
}

export { registerWebAppCommand };
