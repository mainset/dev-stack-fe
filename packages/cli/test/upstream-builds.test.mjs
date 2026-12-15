// Run against the build (`pnpm build && pnpm test`): a dev server following
// another's builds (UpstreamBuilds), against a real event stream (DevEvents)
// served on a local port.
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { DevEvents } from '../dist/esm/services/ssr-dev-server/dev-events.mjs';
import {
  UpstreamBuilds,
  readServerSentEvents,
} from '../dist/esm/services/ssr-dev-server/upstream-builds.mjs';

// NOTE: the real ones, in milliseconds instead of seconds
const TIMING = {
  reconnectInitialDelayMs: 20,
  reconnectMaxDelayMs: 50,
  connectWaitMs: 300,
};

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();

      server.close(() => resolve(port));
    });
  });

const servers = new Set();

/** An upstream's dev server: its build events, and the file a host loads from it. */
function startUpstreamServer(port, { hasEvents = true } = {}) {
  const events = new DevEvents();
  const server = http.createServer((req, res) => {
    if (hasEvents && req.url === '/__mainset__/dev/events') {
      events.subscribe(req, res);
    } else if (req.url === '/ssr-remoteEntry.js') {
      res.end('// remote entry');
    } else {
      res.writeHead(404).end();
    }
  });

  servers.add(server);

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () =>
      resolve({
        events,
        stop: () =>
          new Promise((done) => {
            servers.delete(server);
            server.closeAllConnections();
            server.close(done);
          }),
      }),
    );
  });
}

const following = new Set();

/** Follows the dev server on {port}; `upstream()` is its latest state. */
function follow(port) {
  const builds = new UpstreamBuilds(() => {}, TIMING);

  following.add(builds);
  builds.follow([
    { name: 'landing', url: `http://127.0.0.1:${port}/ssr-remoteEntry.js` },
  ]);

  return { builds, upstream: () => builds.list()[0] };
}

const waitFor = async (predicate, timeoutMs = 3_000) => {
  const startedAt = Date.now();

  while (!predicate()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('timed out');
    }

    // eslint-disable-next-line no-await-in-loop
    await sleep(10);
  }
};

afterEach(async () => {
  following.forEach((builds) => builds.follow([]));
  following.clear();
  await Promise.all(
    [...servers].map(
      (server) =>
        new Promise((done) => {
          server.closeAllConnections();
          server.close(done);
        }),
    ),
  );
  servers.clear();
});

describe('UpstreamBuilds', () => {
  it("follows an upstream's builds", async () => {
    const port = await freePort();
    const { events } = await startUpstreamServer(port);
    const { upstream } = follow(port);

    events.publish('build', { phase: 'building' });
    await waitFor(() => upstream().phase === 'building');

    events.publish('build', { phase: 'built', hash: 'u1' });
    await waitFor(() => upstream().phase === 'built');
    assert.equal(upstream().builtHash, 'u1');

    events.publish('build', { phase: 'failed', message: 'Syntax error' });
    await waitFor(() => upstream().phase === 'failed');
    assert.equal(upstream().message, 'Syntax error');
    // NOTE: the previous build is still what the host loads
    assert.equal(upstream().builtHash, 'u1');
  });

  it('learns the latest build as soon as it connects', async () => {
    const port = await freePort();
    const { events } = await startUpstreamServer(port);

    events.publish('build', { phase: 'built', hash: 'u1' });

    const { upstream } = follow(port);

    await waitFor(() => upstream().builtHash === 'u1');
  });

  it('waits for an unreachable upstream for a while, then no longer, and still connects once it runs', async () => {
    const port = await freePort();
    const { upstream } = follow(port);

    assert.equal(upstream().phase, 'connecting');
    await sleep(TIMING.connectWaitMs / 2);
    assert.equal(upstream().phase, 'connecting');
    await waitFor(() => upstream().phase === 'unavailable');
    assert.equal(upstream().builtHash, null);

    const { events } = await startUpstreamServer(port);

    events.publish('build', { phase: 'built', hash: 'u1' });
    await waitFor(() => upstream().phase === 'built');
  });

  it('reconnects once its dev server restarts, and learns what it built since', async () => {
    const port = await freePort();
    const first = await startUpstreamServer(port);
    const { upstream } = follow(port);

    first.events.publish('build', { phase: 'built', hash: 'u1' });
    await waitFor(() => upstream().builtHash === 'u1');

    await first.stop();
    await waitFor(() => upstream().phase === 'connecting');

    const second = await startUpstreamServer(port);

    second.events.publish('build', { phase: 'built', hash: 'u2' });
    await waitFor(() => upstream().builtHash === 'u2');
    assert.equal(upstream().phase, 'built');
  });

  it('loads a server without build events as it is (a CDN, a static server)', async () => {
    const port = await freePort();

    await startUpstreamServer(port, { hasEvents: false });

    const { upstream } = follow(port);

    await waitFor(() => upstream().phase === 'static');
    assert.equal(upstream().builtHash, 'static');
  });

  it('stops following an upstream no longer named', async () => {
    const port = await freePort();
    const { events } = await startUpstreamServer(port);
    const { builds, upstream } = follow(port);

    events.publish('build', { phase: 'built', hash: 'u1' });
    await waitFor(() => upstream()?.builtHash === 'u1');

    builds.follow([]);
    assert.deepEqual(builds.list(), []);
  });

  it('reports each change', async () => {
    const port = await freePort();
    const { events } = await startUpstreamServer(port);
    let changes = 0;
    const builds = new UpstreamBuilds(() => {
      changes += 1;
    }, TIMING);

    following.add(builds);
    builds.follow([{ name: 'landing', url: `http://127.0.0.1:${port}/` }]);
    assert.equal(changes, 1);

    events.publish('build', { phase: 'built', hash: 'u1' });
    await waitFor(() => changes === 2);
  });
});

describe('DevEvents', () => {
  it('sends each event once, and only when it changes', async () => {
    const port = await freePort();
    const { events } = await startUpstreamServer(port);

    events.publish('build', { phase: 'built', hash: 'u1' });

    const abortController = new AbortController();
    const response = await fetch(
      `http://127.0.0.1:${port}/__mainset__/dev/events`,
      {
        signal: abortController.signal,
      },
    );
    const received = [];
    const reading = (async () => {
      for await (const event of readServerSentEvents(response.body)) {
        received.push(event);
      }
    })().catch(() => {});

    await waitFor(() => received.length === 1);
    events.publish('build', { phase: 'built', hash: 'u1' });
    events.publish('build', { phase: 'building' });
    await waitFor(() => received.length === 2);
    await sleep(30);

    assert.deepEqual(
      received.map(({ data }) => JSON.parse(data)),
      [{ phase: 'built', hash: 'u1' }, { phase: 'building' }],
    );

    abortController.abort();
    await reading;
  });
});
