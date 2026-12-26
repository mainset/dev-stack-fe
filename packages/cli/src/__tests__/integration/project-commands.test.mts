// The commands that run other tools (webpack, Rslib, tsc) and servers, on small
// projects made for each test. The tools are fakes that write down how they
// were called: what is tested here is the CLI, and it takes milliseconds.
// They run the built CLI: `pnpm build` comes first.
import { afterAll, describe, expect, it } from '@mainset/cli/test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  CLI_PACKAGE_PATH,
  createFakeTool,
  createProject,
  fetchOnceUp,
  getFreePort,
  linkPackages,
  readFakeToolCalls,
  removeProjects,
  runCLI,
  spawnNode,
  startCLI,
  waitForExit,
  waitForFakeToolCalls,
  waitForOutput,
} from '../helpers/cli-project.mjs';

const RUN__TIMEOUT_MS = 60_000;

const BUNDLER_PATH = 'node_modules/@mainset/bundler-webpack';
const BUILDER_PATH = 'node_modules/@mainset/builder-rslib';
const DEV_STACK_PATH = 'node_modules/@mainset/dev-stack-fe';

const PACKAGE_JSON = '{ "type": "module" }';

// As npm and yarn install them: every package side by side
const HOISTED_WEBPACK = {
  [`${BUNDLER_PATH}/package.json`]: PACKAGE_JSON,
  ...createFakeTool('node_modules/webpack', {
    name: 'webpack',
    binName: 'webpack',
  }),
};

const HOISTED_RSLIB = {
  [`${BUILDER_PATH}/package.json`]: PACKAGE_JSON,
  ...createFakeTool('node_modules/@rslib/core', {
    name: '@rslib/core',
    binName: 'rslib',
  }),
};

const HOISTED_TSC = {
  [`${DEV_STACK_PATH}/package.json`]: PACKAGE_JSON,
  ...createFakeTool('node_modules/@typescript/native', {
    name: 'typescript',
    binName: 'tsc',
  }),
};

const BUILT_FILE = { 'dist/built-before.js': '' };

const hasBuiltFile = (projectPath: string) =>
  fs.existsSync(path.join(projectPath, 'dist/built-before.js'));

afterAll(removeProjects);

describe.concurrent('ms-cli', { timeout: RUN__TIMEOUT_MS }, () => {
  it('prints the version of the package', async () => {
    const { version } = JSON.parse(
      fs.readFileSync(path.join(CLI_PACKAGE_PATH, 'package.json'), 'utf8'),
    );
    const { output } = await runCLI(createProject(), ['--version']);

    expect(output.trim()).toBe(version);
  });

  it('fails when something is thrown and nothing catches it', async () => {
    const utilsUrl = pathToFileURL(
      path.join(CLI_PACKAGE_PATH, 'dist/esm/utils/index.mjs'),
    ).href;

    const { status, output } = await waitForExit(
      spawnNode(createProject(), [
        '--input-type=module',
        '--eval',
        `import ${JSON.stringify(utilsUrl)}; setTimeout(() => { throw new Error('nobody catches this'); });`,
      ]),
    );

    expect(output).toContain('nobody catches this');
    expect(status).toBe(1);
  });

  it('lets what runs in its process stop too, when it is told to', async () => {
    const utilsUrl = pathToFileURL(
      path.join(CLI_PACKAGE_PATH, 'dist/esm/utils/index.mjs'),
    ).href;
    const child = spawnNode(createProject(), [
      '--input-type=module',
      '--eval',
      `await import(${JSON.stringify(utilsUrl)});
       process.on('SIGTERM', () => console.log('a plugin stopped its workers'));
       setInterval(() => {}, 1000);
       console.log('ready');`,
    ]);
    const exit = waitForExit(child);

    await waitForOutput(child, 'ready');
    child.kill('SIGTERM');

    expect((await exit).output).toContain('a plugin stopped its workers');
  });
});

describe.concurrent(
  'ms-cli web-app --exec build',
  { timeout: RUN__TIMEOUT_MS },
  () => {
    it('gives webpack the config of the bundler, in a path with spaces', async () => {
      const projectPath = createProject({ ...HOISTED_WEBPACK, ...BUILT_FILE });
      const { status, output } = await runCLI(projectPath, [
        'web-app',
        '--exec',
        'build',
      ]);

      expect(output).not.toContain('DeprecationWarning');
      expect(status).toBe(0);
      expect(readFakeToolCalls(projectPath)).toEqual([
        {
          tool: 'webpack',
          args: [
            '--config',
            path.join(
              projectPath,
              BUNDLER_PATH,
              'dist/esm/webpack-config/webapp.ssr.config.mjs',
            ),
          ],
          env: { MS_CLI__WEBPACK_SERVE_MODE: 'ssr' },
        },
      ]);
      expect(hasBuiltFile(projectPath)).toBe(false);
    });

    it("finds webpack in a monorepo's root, and the app's own config", async () => {
      const repositoryPath = createProject({
        ...HOISTED_WEBPACK,
        'apps/web/package.json': PACKAGE_JSON,
        'apps/web/config/webpack.config.mjs': 'export default {};',
      });
      const projectPath = path.join(repositoryPath, 'apps/web');
      const { status } = await runCLI(projectPath, [
        ...['web-app', '--exec', 'build', '--serveMode', 'csr'],
      ]);

      expect(status).toBe(0);
      expect(readFakeToolCalls(projectPath)).toMatchObject([
        {
          args: [
            '--config',
            path.join(projectPath, 'config/webpack.config.mjs'),
          ],
          env: { MS_CLI__WEBPACK_SERVE_MODE: 'csr' },
        },
      ]);
    });

    it('fails when webpack does', async () => {
      const { status, output } = await runCLI(
        createProject({
          ...HOISTED_WEBPACK,
          ...createFakeTool('node_modules/webpack', {
            name: 'webpack',
            binName: 'webpack',
            exitCode: 2,
          }),
        }),
        ['web-app', '--exec', 'build'],
      );

      expect(status).toBe(1);
      expect(output).not.toContain('completed successfully');
    });

    it('says which package is missing, and keeps the last build', async () => {
      const projectPath = createProject(BUILT_FILE);
      const { status, output } = await runCLI(projectPath, [
        ...['web-app', '--exec', 'build'],
      ]);

      expect(status).toBe(1);
      expect(output).toContain('"@mainset/bundler-webpack" is not installed');
      expect(output).not.toContain('at Object.');
      expect(hasBuiltFile(projectPath)).toBe(true);
    });

    it('refuses a config that does not exist, and keeps the last build', async () => {
      const projectPath = createProject({ ...HOISTED_WEBPACK, ...BUILT_FILE });
      const { status, output } = await runCLI(projectPath, [
        ...['web-app', '--exec', 'build', '--config', './config/typo.mjs'],
      ]);

      expect(status).toBe(1);
      expect(output).toContain('typo.mjs');
      expect(readFakeToolCalls(projectPath)).toEqual([]);
      expect(hasBuiltFile(projectPath)).toBe(true);
    });

    it.each([
      [['--exec', 'biuld'], 'build, serve, serve-static'],
      [['--exec', 'build', '--serveMode', 'srr'], 'ssr, csr'],
    ])('refuses a wrong value: %j', async (args, choices) => {
      const projectPath = createProject({ ...HOISTED_WEBPACK, ...BUILT_FILE });
      const { status, output } = await runCLI(projectPath, [
        'web-app',
        ...args,
      ]);

      expect(status).toBe(1);
      expect(output).toContain(choices);
      expect(hasBuiltFile(projectPath)).toBe(true);
    });
  },
);

describe.concurrent(
  'ms-cli web-app --exec serve --serveMode csr',
  { timeout: RUN__TIMEOUT_MS },
  () => {
    it.each([
      [[], ['--open']],
      [['--no-open'], []],
    ])('opens the browser unless told not to: %j', async (args, openArgs) => {
      const projectPath = createProject({
        ...HOISTED_WEBPACK,
        'config/webpack.config.mjs': 'export default {};',
      });

      await runCLI(projectPath, [
        ...['web-app', '--exec', 'serve', '--serveMode', 'csr'],
        ...args,
      ]);

      expect(readFakeToolCalls(projectPath)).toMatchObject([
        {
          args: [
            'serve',
            '--config',
            path.join(projectPath, 'config/webpack.config.mjs'),
            ...openArgs,
          ],
        },
      ]);
    });
  },
);

describe.concurrent(
  'ms-cli web-app --exec serve-static',
  { timeout: RUN__TIMEOUT_MS },
  () => {
    it('serves a client-rendered build with no bundler installed', async () => {
      const port = await getFreePort();
      const server = startCLI(
        createProject({
          'dist/index.html': '<p>the app</p>',
          'config/serve-static.config.json': JSON.stringify({
            listenPort: port,
          }),
        }),
        ['web-app', '--exec', 'serve-static', '--serveMode', 'csr'],
      );

      try {
        const response = await fetchOnceUp(`http://localhost:${port}/`);

        expect(await response.text()).toContain('the app');
      } finally {
        server.kill();
      }
    });

    it('serves a server-rendered build with no bundler installed', async () => {
      const port = await getFreePort();
      const server = startCLI(
        createProject({
          'dist/private/ssr-server.config.mjs': `export default { listenPort: ${port}, renderSSRContentByPath: { '/{*any}': async () => ({ html: '<p>the page</p>' }) } };`,
        }),
        ['web-app', '--exec', 'serve-static'],
      );

      try {
        const response = await fetchOnceUp(`http://localhost:${port}/`);

        expect(await response.text()).toContain('the page');
      } finally {
        server.kill();
      }
    });

    it.each([
      ['no {serveStatics}', ''],
      ['only a {publicPath}', `serveStatics: [{ publicPath: '/' }],`],
    ])(
      "never serves the server's own code, with %s",
      async (_, serveStatics) => {
        const port = await getFreePort();
        const server = startCLI(
          createProject({
            'dist/public/js/main.js': 'the script',
            'dist/private/ssr-server.config.mjs': `export default { listenPort: ${port}, ${serveStatics} renderSSRContentByPath: { '/{*any}': async () => ({ html: '<p>the page</p>' }) } };`,
          }),
          ['web-app', '--exec', 'serve-static'],
        );

        try {
          const code = await fetchOnceUp(
            `http://localhost:${port}/private/ssr-server.config.mjs`,
          );
          const script = await fetch(`http://localhost:${port}/js/main.js`);

          expect(await code.text()).toBe('<p>the page</p>');
          expect(await script.text()).toBe('the script');
        } finally {
          server.kill();
        }
      },
    );

    it('forwards a WebSocket that is its first request', async () => {
      const target = http.createServer();
      target.on('upgrade', (req, socket) => {
        socket.end(
          `HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nX-Path: ${req.url}\r\n\r\n`,
        );
      });
      await new Promise<void>((resolve) => {
        target.listen(0, '127.0.0.1', resolve);
      });

      const { port: targetPort } = target.address() as AddressInfo;
      const port = await getFreePort();
      const server = startCLI(
        createProject({
          'dist/index.html': '<p>the app</p>',
          'config/serve-static.config.json': JSON.stringify({
            listenPort: port,
            proxyConfigByPath: {
              '/live/': {
                pathFilter: '/live/',
                target: `http://127.0.0.1:${targetPort}`,
                ws: true,
              },
            },
          }),
        }),
        ['web-app', '--exec', 'serve-static', '--serveMode', 'csr'],
      );

      try {
        await waitForOutput(server, 'listening at');

        const upgradedPath = await new Promise((resolve, reject) => {
          http
            .get({
              host: 'localhost',
              port,
              path: '/live/chat',
              headers: { Connection: 'Upgrade', Upgrade: 'websocket' },
              timeout: 5000,
            })
            .on('upgrade', (response, socket) => {
              socket.destroy();
              resolve(response.headers['x-path']);
            })
            .on('timeout', () => reject(new Error('not forwarded')))
            .on('error', reject);
        });

        expect(upgradedPath).toBe('/live/chat');
      } finally {
        server.kill();
        target.close();
      }
    });

    it('listens on PORT when the config names no port', async () => {
      const port = await getFreePort();
      const server = startCLI(
        createProject({ 'dist/index.html': '<p>the app</p>' }),
        ['web-app', '--exec', 'serve-static', '--serveMode', 'csr'],
        { PORT: String(port) },
      );

      try {
        const response = await fetchOnceUp(`http://localhost:${port}/`);

        expect(await response.text()).toContain('the app');
      } finally {
        server.kill();
      }
    });

    it('refuses a PORT that is not one', async () => {
      const { status, output } = await runCLI(
        createProject(),
        ['web-app', '--exec', 'serve-static', '--serveMode', 'csr'],
        { PORT: '3000 ' },
      );

      expect(status).toBe(1);
      expect(output).toContain('PORT is not a port: "3000 "');
    });

    it('listens only on the address of the config', async () => {
      const port = await getFreePort();
      const server = startCLI(
        createProject({
          'dist/index.html': '<p>the app</p>',
          'config/serve-static.config.json': JSON.stringify({
            listenPort: port,
            listenHost: '127.0.0.1',
          }),
        }),
        ['web-app', '--exec', 'serve-static', '--serveMode', 'csr'],
      );
      const exit = waitForExit(server);

      try {
        await fetchOnceUp(`http://127.0.0.1:${port}/`);
        // NOTE: IPv6's own loopback: a server on every address answers there
        await expect(fetch(`http://[::1]:${port}/`)).rejects.toThrow();
      } finally {
        server.kill();
      }

      expect((await exit).output).toContain(
        `listening at http://127.0.0.1:${port}`,
      );
    });

    it('starts without the target of a proxy rule, and says so', async () => {
      const port = await getFreePort();
      const server = startCLI(
        createProject({
          'dist/index.html': '<p>the app</p>',
          'config/serve-static.config.mjs': `export default { listenPort: ${port}, proxyConfigByPath: { '/api/': { pathFilter: '/api/', target: process.env.MISSING_URL } } };`,
        }),
        ['web-app', '--exec', 'serve-static', '--serveMode', 'csr'],
      );
      const exit = waitForExit(server);

      try {
        const response = await fetchOnceUp(`http://localhost:${port}/`);

        expect(await response.text()).toContain('the app');
        expect(response.headers.get('x-powered-by')).toBeNull();
      } finally {
        server.kill();
      }

      expect((await exit).output).toContain('proxy rule "/api/" has no target');
    });

    it('exits when the server crashes, for what runs it to start it again', async () => {
      const { status, output } = await runCLI(
        createProject({
          'dist/private/ssr-server.config.mjs': `throw new Error('no database');`,
        }),
        ['web-app', '--exec', 'serve-static'],
      );

      expect(status).toBe(1);
      expect(output).toContain('no database');
    });
  },
);

describe.concurrent('ms-cli node-sourcer', { timeout: RUN__TIMEOUT_MS }, () => {
  it('builds with Rslib, then writes the types', async () => {
    const projectPath = createProject({ ...HOISTED_RSLIB, ...HOISTED_TSC });
    const { status } = await runCLI(projectPath, [
      ...['node-sourcer', '--exec', 'build', '--target', 'web', '--bundless'],
    ]);

    expect(status).toBe(0);
    expect(readFakeToolCalls(projectPath)).toEqual([
      {
        tool: 'rslib',
        args: [
          'build',
          '--config',
          path.join(
            projectPath,
            BUILDER_PATH,
            'dist/esm/rslib.web-package.config.mjs',
          ),
          '--no-bundle',
        ],
        env: { MS_CLI__RSLIB_BUNDLESS_MODE: 'true' },
      },
      {
        tool: 'tsc',
        args: ['--project', path.join(projectPath, 'tsconfig.build-type.json')],
        env: {},
      },
    ]);
  });

  it('gives Rslib no empty argument in watch mode', async () => {
    const projectPath = createProject({ ...HOISTED_RSLIB, ...HOISTED_TSC });

    const watch = startCLI(projectPath, ['node-sourcer', '--exec', 'watch']);
    const exit = waitForExit(watch);

    // NOTE: Rslib and tsc run side by side, in no fixed order
    const calls = await waitForFakeToolCalls(projectPath, 2);
    watch.kill();
    await exit;

    const rslibCall = calls.find(({ tool }) => tool === 'rslib');

    expect(rslibCall?.args).toEqual([
      'build',
      '--config',
      path.join(
        projectPath,
        BUILDER_PATH,
        'dist/esm/rslib.node-sourcer.config.mjs',
      ),
      '--watch',
    ]);
  });

  it.each([
    [['--exec', 'build', '--target', 'browser'], 'node, web, react'],
    [['--exec', 'build', '--config', './typo.config.mts'], 'typo.config.mts'],
  ])('refuses a wrong value: %j', async (args, message) => {
    const projectPath = createProject({
      ...HOISTED_RSLIB,
      ...HOISTED_TSC,
      ...BUILT_FILE,
    });
    const { status, output } = await runCLI(projectPath, [
      'node-sourcer',
      ...args,
    ]);

    expect(status).toBe(1);
    expect(output).toContain(message);
    expect(readFakeToolCalls(projectPath)).toEqual([]);
    expect(hasBuiltFile(projectPath)).toBe(true);
  });
});

describe.concurrent('ms-cli source-code', { timeout: RUN__TIMEOUT_MS }, () => {
  it.each(['relative', 'absolute'])('takes a %s config path', async (kind) => {
    const projectPath = createProject({
      ...HOISTED_TSC,
      'config/tsconfig.json': '{}',
    });
    const configPath = path.join(projectPath, 'config/tsconfig.json');
    const { status } = await runCLI(projectPath, [
      ...['source-code', '--exec', 'compile', '--config'],
      kind === 'absolute' ? configPath : './config/tsconfig.json',
    ]);

    expect(status).toBe(0);
    expect(readFakeToolCalls(projectPath)).toMatchObject([
      { tool: 'tsc', args: ['--showConfig', '--project', configPath] },
      { tool: 'tsc', args: ['--project', configPath] },
    ]);
  });

  it('only checks the types with a config that writes nothing, and keeps the last build', async () => {
    const projectPath = createProject({
      ...BUILT_FILE,
      'src/index.ts': 'export const a = 1;',
      'tsconfig.base.json': '{ "compilerOptions": { "noEmit": true } }',
      'tsconfig.json': '{ "extends": "./tsconfig.base.json" }',
    });
    linkPackages(projectPath, {
      '@mainset/dev-stack-fe': path.join(CLI_PACKAGE_PATH, '../dev-stack-fe'),
    });
    const { status, output } = await runCLI(projectPath, [
      ...['source-code', '--exec', 'compile'],
    ]);

    expect(status).toBe(0);
    expect(output).toContain('source-code --exec check');
    expect(hasBuiltFile(projectPath)).toBe(true);
  });

  it('checks the types, and keeps the last build', async () => {
    const projectPath = createProject({
      ...HOISTED_TSC,
      ...BUILT_FILE,
      'tsconfig.json': '{}',
    });
    const { status } = await runCLI(projectPath, [
      ...['source-code', '--exec', 'check'],
    ]);

    expect(status).toBe(0);
    expect(readFakeToolCalls(projectPath)).toMatchObject([
      {
        args: [
          '--project',
          path.join(projectPath, 'tsconfig.json'),
          '--noEmit',
        ],
      },
    ]);
    expect(hasBuiltFile(projectPath)).toBe(true);
  });

  it('refuses a config that does not exist, and keeps the last build', async () => {
    const projectPath = createProject({ ...HOISTED_TSC, ...BUILT_FILE });
    const { status, output } = await runCLI(projectPath, [
      ...['source-code', '--exec', 'compile', '--config', './typo.json'],
    ]);

    expect(status).toBe(1);
    expect(output).toContain('typo.json');
    expect(hasBuiltFile(projectPath)).toBe(true);
  });
});
