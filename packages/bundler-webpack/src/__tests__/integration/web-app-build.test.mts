// A small app built and served as a project does it, with the real webpack. It
// is outside this repository, so nothing here is found by accident.
// They run the built packages: `pnpm run build:packages` comes first.
import { afterAll, beforeAll, describe, expect, it } from '@mainset/cli/test';
import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const RUN__TIMEOUT_MS = 60_000;

const PACKAGES_PATH = fileURLToPath(new URL('../../../../', import.meta.url));
const CLI_ENTRY_PATH = path.join(PACKAGES_PATH, 'cli/dist/esm/mainset-cli.mjs');
const BUNDLER_PATH = path.join(PACKAGES_PATH, 'bundler-webpack');

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const APP_FILES = {
  'package.json': '{ "name": "small-app", "type": "module" }',
  'public/robots.txt': 'User-agent: *',
  'secret.txt': 'not for the network',
  'config/ssr-server.config.mts': `
    import { renderPage } from '../src/page';

    export default {
      listenPort: Number(process.env.TEST__PORT),
      serveStatics: [{ rootPath: './dist/public' }],
      renderSSRContentByPath: {
        '/{*any}': async () => ({ html: await renderPage() }),
      },
    };`,
  'src/index.template.html': '<!doctype html><html><body></body></html>',
  'src/index.ts': `
    import { renderPage } from './page';

    renderPage().then((html: string) => { document.body.innerHTML = html; });`,
  'src/page.ts': `
    import dotUrl from './dot.png';
    import { dot } from './page.module.scss';

    export const renderPage = async () => {
      const { lazyText } = await import('./lazy');

      return \`<img class="\${dot}" src="\${dotUrl}"><p>\${lazyText}</p>\`;
    };`,
  'src/lazy.ts': `export const lazyText = 'loaded lazily';`,
  'src/page.module.scss': '.dot { width: 10px; }',
};

const projects: string[] = [];
const servers: ChildProcess[] = [];

function createApp(files: Record<string, string> = {}) {
  const appPath = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'bundler webpack app-')),
  );
  projects.push(appPath);

  for (const [filePath, content] of Object.entries({
    ...APP_FILES,
    ...files,
  })) {
    const absolutePath = path.join(appPath, filePath);

    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, content);
  }

  fs.writeFileSync(path.join(appPath, 'src/dot.png'), PIXEL_PNG);

  fs.mkdirSync(path.join(appPath, 'node_modules/@mainset'), {
    recursive: true,
  });
  ['cli', 'bundler-webpack'].forEach((packageName) => {
    fs.symlinkSync(
      path.join(PACKAGES_PATH, packageName),
      path.join(appPath, 'node_modules/@mainset', packageName),
      'junction',
    );
  });

  return appPath;
}

const spawnNode = (
  cwd: string,
  args: string[],
  env: Record<string, string | undefined> = {},
) =>
  spawn(process.execPath, args, {
    cwd,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      // NOTE: pnpm's launchers set it to every package they installed
      NODE_PATH: undefined,
      ...env,
    } as NodeJS.ProcessEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

async function buildApp(appPath: string, args: string[] = []) {
  const child = spawnNode(appPath, [
    ...[CLI_ENTRY_PATH, 'web-app', '--exec', 'build', ...args],
  ]);
  const [status, stdout, stderr] = await Promise.all([
    new Promise((resolve) => {
      child.on('close', resolve);
    }),
    text(child.stdout),
    text(child.stderr),
  ]);

  if (status !== 0) {
    throw new Error(`The build failed:\n${stdout}${stderr}`);
  }
}

const getFreePort = () =>
  new Promise<number>((resolve) => {
    const server = net.createServer();

    server.listen(0, () => {
      const { port } = server.address() as net.AddressInfo;

      server.close(() => resolve(port));
    });
  });

/** The answer of {server}, once it listens. Fails as soon as it exits. */
async function fetchOnceUp(
  url: string,
  server: ChildProcess,
): Promise<Response> {
  try {
    return await fetch(url);
  } catch (error) {
    if (server.exitCode !== null) {
      throw new Error(`The server exited with ${server.exitCode}`, {
        cause: error,
      });
    }

    await setTimeout(100);

    return fetchOnceUp(url, server);
  }
}

/** The page the built SSR server answers with, and an image's URL in it. */
async function fetchServerPage(appPath: string) {
  const port = await getFreePort();
  const server = spawnNode(
    appPath,
    [CLI_ENTRY_PATH, 'web-app', '--exec', 'serve-static'],
    { TEST__PORT: String(port) },
  );
  const errors = text(server.stderr);
  servers.push(server);

  const origin = `http://localhost:${port}`;
  const response = await fetchOnceUp(`${origin}/en/docs/page`, server);
  const html = await response.text();

  if (!response.ok) {
    server.kill();
    throw new Error(`The server failed: ${await errors}`);
  }

  return { origin, html, imageUrl: /src="([^"]*)"/u.exec(html)?.[1] };
}

const listFiles = (folderPath: string) => fs.readdirSync(folderPath).sort();

afterAll(() => {
  servers.forEach((server) => server.kill());
  projects.forEach((projectPath) => {
    fs.rmSync(projectPath, { recursive: true, force: true });
  });
});

describe.concurrent('a web app', { timeout: RUN__TIMEOUT_MS }, () => {
  it('has the same image URL from the server and in the browser', async () => {
    const appPath = createApp();
    await buildApp(appPath);

    const [imageName] = listFiles(
      path.join(appPath, 'dist/public/assets/images'),
    );
    const { origin, html, imageUrl } = await fetchServerPage(appPath);

    expect(html).toContain('loaded lazily');
    expect(imageUrl).toBe(`/assets/images/${imageName}`);
    expect(
      (await fetch(`${origin}${imageUrl}`)).headers.get('content-type'),
    ).toBe('image/png');
    expect(html).toContain('loaded lazily');
  });

  it("follows the app's own publicPath, on the server too", async () => {
    const appPath = createApp({
      'config/webpack.config.mjs': `
        import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

        export default generateEnvBasedWebpackConfig({
          output: { publicPath: 'https://cdn.example.test/app/' },
        });`,
    });
    await buildApp(appPath);

    const { html, imageUrl } = await fetchServerPage(appPath);

    expect(imageUrl).toMatch(
      /^https:\/\/cdn\.example\.test\/app\/assets\/images\/dot\./u,
    );
    // NOTE: the server's own chunks are next to it, not on the CDN
    expect(html).toContain('loaded lazily');
  });

  it('renames only the files that changed', async () => {
    const [before, afterScriptChange, afterStyleChange] = await Promise.all(
      [
        {},
        {
          'src/index.ts': `${APP_FILES['src/index.ts']}\nconsole.log('changed');`,
        },
        { 'src/page.module.scss': '.dot { width: 20px; }' },
      ].map(async (files) => {
        const appPath = createApp(files);
        await buildApp(appPath, ['--serveMode', 'csr']);

        return {
          js: listFiles(path.join(appPath, 'dist/js')),
          css: listFiles(path.join(appPath, 'dist/css')),
        };
      }),
    );

    expect(afterScriptChange!.css).toEqual(before!.css);
    expect(afterScriptChange!.js).not.toEqual(before!.js);
    expect(afterStyleChange!.js).toEqual(before!.js);
    expect(afterStyleChange!.css).not.toEqual(before!.css);
  });
});

describe('the dev server of a client-rendered app', () => {
  let origin: string;

  beforeAll(async () => {
    const appPath = createApp({
      // NOTE: a new app has no {.env} yet: the rule is off, the server starts
      'config/proxy.config.mjs': `export default { '/api/': { pathFilter: '/api/', target: process.env.MISSING_URL } };`,
    });
    const port = await getFreePort();

    // NOTE: not through `ms-cli`, which opens a browser
    const server = spawnNode(
      appPath,
      [
        path.join(BUNDLER_PATH, 'node_modules/webpack/bin/webpack.js'),
        'serve',
        '--config',
        path.join(
          BUNDLER_PATH,
          'dist/esm/webpack-config/dev-server.csr.config.mjs',
        ),
      ],
      {
        NODE_ENV: 'development',
        MS_CLI__WEBPACK_SERVE_MODE: 'csr',
        PORT: String(port),
      },
    );
    servers.push(server);
    origin = `http://localhost:${port}`;
    await fetchOnceUp(origin, server);
  }, RUN__TIMEOUT_MS);

  it("serves the app and its `public` folder, not the project's files", async () => {
    const [page, robots, secret] = await Promise.all(
      ['/', '/robots.txt', '/secret.txt'].map((url) =>
        fetch(`${origin}${url}`),
      ),
    );

    expect(await page!.text()).toContain('<script');
    expect(await robots!.text()).toBe('User-agent: *');
    expect(secret!.status).toBe(404);
  });
});
