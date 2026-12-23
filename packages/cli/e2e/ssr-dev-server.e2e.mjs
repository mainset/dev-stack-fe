// `ms-cli web-app --exec serve` on apps/example-react, end to end: webpack,
// render processes, the proxy, and the build events, as a developer uses them.
//
// Slow (real webpack builds): run on its own, `pnpm test:e2e`, after
// building the packages (`pnpm build:packages` at the repository root). Needs
// port 3000 free. It edits the app's HomePage.tsx, and restores it.
import { test } from '@mainset/cli/e2e';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

import { readServerSentEvents } from './read-server-sent-events.mjs';

const APP_DIR = fileURLToPath(
  new URL('../../../apps/example-react/', import.meta.url),
);
const PAGE_PATH = `${APP_DIR}src/pages/Home/HomePage.tsx`;
const ORIGIN = 'http://localhost:3000';

const originalPage = fs.readFileSync(PAGE_PATH, 'utf8');

const editPage = (edit) => fs.writeFileSync(PAGE_PATH, edit(originalPage));

const isPortFree = () =>
  fetch(ORIGIN, { signal: AbortSignal.timeout(1_000) }).then(
    () => false,
    () => true,
  );

const waitFor = async (check, timeoutMs, what) => {
  const startedAt = Date.now();

  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    if (await check()) {
      return;
    }

    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`timed out waiting for ${what()}`);
    }

    // eslint-disable-next-line no-await-in-loop
    await sleep(200);
  }
};

const getPage = async () => {
  const response = await fetch(ORIGIN);
  const html = await response.text();

  return {
    status: response.status,
    html,
    generation: html.match(/data-generation="([^"]*)"/u)?.[1] ?? null,
  };
};

/** The dev server's latest `server` event: sent first to a new connection. */
const getServerEvent = async () => {
  const abortController = new AbortController();
  const response = await fetch(`${ORIGIN}/__mainset__/dev/events`, {
    signal: abortController.signal,
  });

  try {
    for await (const { event, data } of readServerSentEvents(response.body)) {
      if (event === 'server') {
        return JSON.parse(data);
      }
    }

    return null;
  } finally {
    abortController.abort();
  }
};

// NOTE: this app's render processes only: they run ssr-server.mjs with its
// compiled config
const countRenderProcesses = () =>
  execFileSync('ps', ['-A', '-o', 'command='], { encoding: 'utf8' })
    .split('\n')
    .filter((command) =>
      command.includes(
        `ssr-server.mjs --ssrServerConfig ${APP_DIR}dist/private/ssr-server.config.mjs`,
      ),
    ).length;

test.describe('ms-cli web-app --exec serve (SSR)', () => {
  let devServer;
  let output = '';

  test.beforeAll(async () => {
    assert.ok(
      await isPortFree(),
      `port 3000 is taken: stop what runs there first`,
    );

    devServer = spawn(
      './node_modules/.bin/ms-cli',
      ['web-app', '--exec', 'serve'],
      {
        cwd: APP_DIR,
        env: {
          // NOTE: a fresh checkout has no {.env}, and the app doesn't start
          // without its variables
          ...parseEnv(fs.readFileSync(`${APP_DIR}.env.example`, 'utf8')),
          ...process.env,
          NODE_ENV: 'development',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    devServer.stdout.on('data', (chunk) => {
      output += chunk;
    });
    devServer.stderr.on('data', (chunk) => {
      output += chunk;
    });

    await waitFor(
      async () => (await getPage().catch(() => null))?.status === 200,
      120_000,
      () => `the first page (dev server output:\n${output.slice(-2_000)})`,
    );
  });

  test.afterAll(async () => {
    fs.writeFileSync(PAGE_PATH, originalPage);
    devServer?.kill();
    await sleep(1_000);
  });

  test('serves the page from a render process, with the reload script', async () => {
    const page = await getPage();

    assert.match(page.html, /Hello world/u);
    assert.ok(page.generation, 'no reload script in the page');
    assert.deepEqual(await getServerEvent(), {
      phase: 'ready',
      generation: page.generation,
    });
    assert.equal(countRenderProcesses(), 1);
  });

  test('serves an edit on the very next request, held while it builds', async () => {
    const before = await getPage();

    editPage((page) => page.replace('Hello world', 'Hello e2e'));
    // NOTE: webpack's watcher notices the change: the request comes after it
    await sleep(300);

    const after = await getPage();

    assert.match(after.html, /Hello e2e/u);
    assert.notEqual(after.generation, before.generation);
    await waitFor(
      () => countRenderProcesses() === 1,
      15_000,
      () => 'the previous render process to stop',
    );
  });

  test('keeps the last good page while a build fails, and reports the error', async () => {
    const before = await getPage();

    editPage((page) =>
      page
        .replace('Hello world', 'Hello e2e')
        .replace('const HomePage', 'const HomePage ='),
    );
    await waitFor(
      async () => (await getServerEvent()).phase === 'failed',
      30_000,
      () => 'the failed build',
    );

    const during = await getPage();

    assert.equal(during.status, 200);
    assert.equal(during.generation, before.generation);
    assert.match((await getServerEvent()).message, /HomePage/u);

    editPage((page) => page.replace('Hello world', 'Hello again'));
    await sleep(300);

    const fixed = await getPage();

    assert.match(fixed.html, /Hello again/u);
    assert.notEqual(fixed.generation, before.generation);
  });

  test('does not restart a render process that crashes as it starts, until the next build', async () => {
    editPage(
      (page) =>
        `${page}\nif (typeof window === 'undefined') setTimeout(() => { throw new Error('e2e crash'); }, 500);\n`,
    );
    await waitFor(
      async () => (await getServerEvent()).phase === 'failed',
      30_000,
      () => 'the crash',
    );
    await sleep(2_000);

    const during = await getPage();

    assert.equal(during.status, 503);
    assert.match(during.html, /exited \(code 1\) \d+s after it started/u);
    assert.equal(countRenderProcesses(), 0);

    editPage((page) => page);
    await waitFor(
      async () => (await getPage()).status === 200,
      30_000,
      () => 'the next build to serve',
    );
  });

  test('leaves nothing running once stopped', async () => {
    devServer.kill();
    await waitFor(isPortFree, 10_000, () => 'port 3000 to be free');
    await waitFor(
      () => countRenderProcesses() === 0,
      10_000,
      () => 'the render processes to stop',
    );
  });
});
