// Small apps on disk, built and served as a project does it, with the real
// webpack. They are outside this repository, so nothing here is found by
// accident.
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

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const projects: string[] = [];
const servers: ChildProcess[] = [];

/** An app holding {files}, with `src/dot.png` and the packages installed. */
function createApp(files: Record<string, string>) {
  const appPath = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'bundler webpack app-')),
  );
  projects.push(appPath);

  for (const [filePath, content] of Object.entries(files)) {
    const absolutePath = path.join(appPath, filePath);

    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, content);
  }

  fs.mkdirSync(path.join(appPath, 'src'), { recursive: true });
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

async function buildApp(
  appPath: string,
  args: string[] = [],
  env: Record<string, string> = {},
) {
  const child = spawnNode(
    appPath,
    [CLI_ENTRY_PATH, 'web-app', '--exec', 'build', ...args],
    env,
  );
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

/** Starts `ms-cli web-app --exec serve-static`. Stopped by {removeApps}. */
async function serveApp(
  appPath: string,
  args: string[] = [],
  env: Record<string, string> = {},
) {
  const port = await getFreePort();
  const server = spawnNode(
    appPath,
    [CLI_ENTRY_PATH, 'web-app', '--exec', 'serve-static', ...args],
    { PORT: String(port), ...env },
  );
  const errors = text(server.stderr);
  servers.push(server);

  const origin = `http://localhost:${env.PORT ?? port}`;

  /** The page at {url}. It throws what the server wrote when it failed. */
  const fetchPage = async (url: string) => {
    const response = await fetchOnceUp(`${origin}${url}`, server);
    const html = await response.text();

    if (!response.ok) {
      server.kill();
      throw new Error(`The server failed: ${await errors}`);
    }

    return html;
  };

  return { origin, fetchPage };
}

/** Starts webpack-dev-server, and returns its origin once it answers. */
async function startDevServer(appPath: string) {
  const port = await getFreePort();
  const server = spawnNode(
    appPath,
    [
      ...[CLI_ENTRY_PATH, 'web-app', '--exec', 'serve'],
      ...['--serveMode', 'csr', '--no-open'],
    ],
    { NODE_ENV: 'development', PORT: String(port) },
  );
  servers.push(server);

  const origin = `http://localhost:${port}`;
  await fetchOnceUp(origin, server);

  return origin;
}

function removeApps() {
  servers.forEach((server) => server.kill());
  projects.forEach((projectPath) => {
    fs.rmSync(projectPath, { recursive: true, force: true });
  });
}

export {
  buildApp,
  createApp,
  getFreePort,
  removeApps,
  RUN__TIMEOUT_MS,
  serveApp,
  startDevServer,
};
