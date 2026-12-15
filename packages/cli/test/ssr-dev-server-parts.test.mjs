// Run against the build (`pnpm build && pnpm test`): the dev server's small
// parts, each on its own.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { InspectorHandover } from '../dist/esm/services/ssr-dev-server/inspector-handover.mjs';
import { withoutInspectorFlags } from '../dist/esm/services/ssr-dev-server/render-process.mjs';
import { RequestGate } from '../dist/esm/services/ssr-dev-server/request-gate.mjs';
import { readServerSentEvents } from '../dist/esm/services/ssr-dev-server/upstream-builds.mjs';

describe('RequestGate', () => {
  it('lets requests through at once while open', async () => {
    const gate = new RequestGate();

    gate.setOpen(true);
    await gate.wait(60_000);
  });

  it('holds requests until it opens', async () => {
    const gate = new RequestGate();
    let isReleased = false;

    const waiting = gate.wait(60_000).then(() => {
      isReleased = true;
    });

    await sleep(10);
    assert.equal(isReleased, false);

    gate.setOpen(true);
    await waiting;
    assert.equal(isReleased, true);
  });

  it('holds them for {timeoutMs} at most', async () => {
    const gate = new RequestGate();
    const startedAt = Date.now();

    await gate.wait(30);
    assert.ok(Date.now() - startedAt >= 25);
  });
});

describe('InspectorHandover', () => {
  const createProcess = (name, opened) => {
    let exit;
    const process = {
      name,
      exited: new Promise((resolve) => {
        exit = resolve;
      }),
      openInspector: (address) => opened.push([name, address]),
    };

    return { process, exit };
  };

  const address = { host: '127.0.0.1', port: 9229 };

  it('opens the inspector of the first render process at once', async () => {
    const opened = [];
    const a = createProcess('a', opened);
    const handover = new InspectorHandover(address, () => true);

    await handover.handOver(a.process);
    assert.deepEqual(opened, [['a', address]]);
  });

  it('moves it to the next one once the previous holder has exited', async () => {
    const opened = [];
    const a = createProcess('a', opened);
    const b = createProcess('b', opened);
    const handover = new InspectorHandover(address, () => true);

    await handover.handOver(a.process);

    const movingToB = handover.handOver(b.process);

    await sleep(10);
    assert.deepEqual(
      opened.map(([name]) => name),
      ['a'],
    );

    a.exit();
    await movingToB;
    assert.deepEqual(
      opened.map(([name]) => name),
      ['a', 'b'],
    );
  });

  it('skips one replaced before the port was free', async () => {
    const opened = [];
    const a = createProcess('a', opened);
    const b = createProcess('b', opened);
    const c = createProcess('c', opened);
    let serving = a.process;
    const handover = new InspectorHandover(
      address,
      (process) => process === serving,
    );

    await handover.handOver(a.process);

    serving = b.process;
    const movingToB = handover.handOver(b.process);

    serving = c.process;
    const movingToC = handover.handOver(c.process);

    a.exit();
    await Promise.all([movingToB, movingToC]);
    assert.deepEqual(
      opened.map(([name]) => name),
      ['a', 'c'],
    );
  });
});

describe('withoutInspectorFlags', () => {
  it('drops every inspector flag a child would inherit', () => {
    assert.deepEqual(
      withoutInspectorFlags([
        '--inspect',
        '--inspect=9229',
        '--inspect-brk=0.0.0.0:9230',
        '--inspect-wait',
        '--inspect-port=9231',
        '--debug-port',
        '9232',
        '--inspect-port',
        '9233',
      ]),
      [],
    );
  });

  it('keeps the other flags, and their values', () => {
    assert.deepEqual(
      withoutInspectorFlags([
        '--max-old-space-size=4096',
        '--inspect',
        '--require',
        './setup.js',
        '--inspector-is-not-a-flag',
      ]),
      [
        '--max-old-space-size=4096',
        '--require',
        './setup.js',
        '--inspector-is-not-a-flag',
      ],
    );
  });
});

describe('readServerSentEvents', () => {
  const streamOf = (...chunks) =>
    new ReadableStream({
      start(controller) {
        chunks.forEach((chunk) =>
          controller.enqueue(new TextEncoder().encode(chunk)),
        );
        controller.close();
      },
    });

  const readAll = async (body) => {
    const events = [];

    for await (const event of readServerSentEvents(body)) {
      events.push(event);
    }

    return events;
  };

  it('reads each event with its data', async () => {
    assert.deepEqual(
      await readAll(
        streamOf(
          'event: build\ndata: {"a":1}\n\nevent: server\ndata: {"b":2}\n\n',
        ),
      ),
      [
        { event: 'build', data: '{"a":1}' },
        { event: 'server', data: '{"b":2}' },
      ],
    );
  });

  it('reads events split anywhere across chunks, with CRLF line ends', async () => {
    assert.deepEqual(
      await readAll(streamOf('ev', 'ent: build\r\nda', 'ta: x\r', '\n\r\n')),
      [{ event: 'build', data: 'x' }],
    );
  });

  it('joins multi-line data, names an unnamed event "message", and skips comments', async () => {
    assert.deepEqual(
      await readAll(
        streamOf(': ping\n\nretry: 1000\n\ndata: one\ndata: two\n\n'),
      ),
      [{ event: 'message', data: 'one\ntwo' }],
    );
  });

  it('drops an event the stream cut off', async () => {
    assert.deepEqual(await readAll(streamOf('event: build\ndata: x\n')), []);
  });
});
