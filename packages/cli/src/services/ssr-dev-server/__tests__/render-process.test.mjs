// Real render processes, with a fake SSR server (fixtures/fake-render-server.mjs)
// instead of an app. They run the built files: `pnpm build` comes first.
import { afterAll as after, describe, it } from '@mainset/cli/test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { RenderProcess } from '../render-process.mts';

const FAKE_SERVER = fileURLToPath(
  new URL('./fixtures/fake-render-server.mjs', import.meta.url),
);

const started = [];

const start = async (behavior) => {
  const renderProcess = await RenderProcess.start({
    ssrServerEntryPath: FAKE_SERVER,
    ssrServerConfigPath: behavior,
  });

  started.push(renderProcess);

  return renderProcess;
};

after(() => started.forEach((renderProcess) => renderProcess.retire(0)));

/** Whether {promise} settles within {ms}. */
const settlesWithin = (promise, ms) =>
  Promise.race([promise.then(() => true), sleep(ms).then(() => false)]);

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();

      server.close(() => resolve(port));
    });
  });

describe('RenderProcess', () => {
  it('starts once the server accepts requests, on a free loopback port', async () => {
    const renderProcess = await start('listen');

    assert.match(renderProcess.target, /^http:\/\/127\.0\.0\.1:\d+$/u);
    assert.equal(renderProcess.listenPort, 4321);
    assert.equal(renderProcess.listenHost, '127.0.0.1');

    const page = await (await fetch(renderProcess.target)).text();

    assert.match(
      page,
      new RegExp(
        `<script src="/__mainset__/dev/client.js" data-generation="${renderProcess.generation}" defer></script></body>`,
        'u',
      ),
    );
  });

  it('gives every process its own generation', async () => {
    const [a, b] = await Promise.all([start('listen'), start('listen')]);

    assert.notEqual(a.generation, b.generation);
    assert.equal(
      (await (await fetch(`${a.target}/report`)).json()).generation,
      a.generation,
    );
  });

  it('fails to start when the server exits before it is ready', async () => {
    await assert.rejects(
      start('exit-early'),
      /exited before it was ready \(code 3\)/u,
    );
  });

  it('reports a crash while it serves, with how long it ran', async () => {
    const renderProcess = await start('crash-after:100');
    const reason = await new Promise((resolve) => {
      renderProcess.onCrash(resolve);
    });

    assert.equal(reason, 'code 4');
    assert.ok(renderProcess.uptimeMs >= 90);
  });

  it('reports no crash once retired', async () => {
    const renderProcess = await start('listen');
    let crashes = 0;

    renderProcess.onCrash(() => {
      crashes += 1;
    });
    renderProcess.retire();
    await renderProcess.exited;
    assert.equal(crashes, 0);
  });

  it('stops at once when retired with nothing in flight', async () => {
    const renderProcess = await start('listen');

    renderProcess.retire();
    assert.equal(await settlesWithin(renderProcess.exited, 2_000), true);
  });

  it('finishes the requests it serves before it stops', async () => {
    const renderProcess = await start('listen');
    const request = new EventEmitter();

    renderProcess.track(request);
    renderProcess.retire();
    assert.equal(await settlesWithin(renderProcess.exited, 200), false);

    request.emit('close');
    assert.equal(await settlesWithin(renderProcess.exited, 2_000), true);
  });

  it('stops after the grace period even with a request still open', async () => {
    const renderProcess = await start('listen');

    renderProcess.track(new EventEmitter());
    renderProcess.retire(100);
    assert.equal(await settlesWithin(renderProcess.exited, 2_000), true);
  });

  it('opens its inspector when asked', async () => {
    const renderProcess = await start('listen');
    const port = await freePort();

    renderProcess.openInspector({ host: '127.0.0.1', port });

    let targets = null;

    for (let attempt = 0; attempt < 50 && !targets; attempt += 1) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(50);
      // eslint-disable-next-line no-await-in-loop
      targets = await fetch(`http://127.0.0.1:${port}/json/list`)
        .then((response) => response.json())
        .catch(() => null);
    }

    assert.ok(targets, 'the inspector never opened');
    assert.match(targets[0].url, /fake-render-server\.mjs$/u);
  });

  it("does not inherit the dev server's inspector flags", async () => {
    const { stdout, stderr } = await promisify(execFile)(
      process.execPath,
      [
        '--inspect=127.0.0.1:0',
        fileURLToPath(
          new URL('./fixtures/start-render-process.mjs', import.meta.url),
        ),
      ],
      {
        env: {
          ...process.env,
          NODE_OPTIONS: '--max-old-space-size=512 --inspect-port=0',
        },
      },
    );
    const report = JSON.parse(stdout.trim().split('\n').at(-1));

    assert.equal(report.hasDroppedInspectorFlags, true);
    assert.deepEqual(report.execArgv, []);
    assert.equal(report.nodeOptions, '--max-old-space-size=512');
    assert.doesNotMatch(stderr, /address already in use/u);
  });
});
