// Run against the build (`pnpm build && pnpm test`): the browser script that
// reloads a page once the dev server serves a newer build, run as is against
// a fake DOM.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import vm from 'node:vm';

import { DEV_CLIENT_SCRIPT } from '../dist/esm/services/ssr-dev-server/dev-events.mjs';

/** Runs the script in a page rendered by {pageGeneration}. */
function loadPage({ pageGeneration = 'g1', visibilityState = 'visible' } = {}) {
  const page = {
    visibilityState,
    reloads: 0,
    errors: [],
    streams: [],
    listeners: {},
  };

  class FakeEventSource {
    constructor(url) {
      this.url = url;
      this.listeners = {};
      this.isClosed = false;
      page.streams.push(this);
    }

    addEventListener(event, listener) {
      this.listeners[event] = listener;
    }

    close() {
      this.isClosed = true;
    }

    send(event, payload) {
      this.listeners[event]?.({ data: JSON.stringify(payload) });
    }
  }

  const on = (event, listener) => {
    page.listeners[event] = listener;
  };

  vm.runInNewContext(DEV_CLIENT_SCRIPT, {
    EventSource: FakeEventSource,
    console: { error: (message) => page.errors.push(message) },
    document: {
      currentScript: { getAttribute: () => pageGeneration },
      get visibilityState() {
        return page.visibilityState;
      },
      addEventListener: on,
    },
    window: {
      location: {
        reload() {
          page.reloads += 1;
        },
      },
      addEventListener: on,
    },
  });

  page.openStreams = () => page.streams.filter(({ isClosed }) => !isClosed);
  page.setVisibility = (state) => {
    page.visibilityState = state;
    page.listeners.visibilitychange();
  };

  return page;
}

describe('the dev client script', () => {
  it("follows the dev server's events", () => {
    const page = loadPage();

    assert.equal(page.openStreams().length, 1);
    assert.equal(page.streams[0].url, '/__mainset__/dev/events');
  });

  it('reloads the page once the server serves another generation', () => {
    const page = loadPage();
    const [stream] = page.streams;

    stream.send('server', { phase: 'ready', generation: 'g1' });
    stream.send('server', { phase: 'building', generation: 'g1' });
    assert.equal(page.reloads, 0);

    stream.send('server', { phase: 'ready', generation: 'g2' });
    assert.equal(page.reloads, 1);
    assert.equal(stream.isClosed, true);
  });

  it('does not reload while the next build is still being started', () => {
    const page = loadPage();

    page.streams[0].send('server', { phase: 'building', generation: 'g2' });
    assert.equal(page.reloads, 0);
  });

  it('reports a failure in the console once, and keeps the page', () => {
    const page = loadPage();
    const [stream] = page.streams;
    const failed = {
      phase: 'failed',
      generation: 'g1',
      message: 'Syntax error',
    };

    stream.send('server', failed);
    stream.send('server', failed);
    assert.deepEqual(page.errors, ['[mainset dev server] Syntax error']);
    assert.equal(page.reloads, 0);
  });

  it('keeps no stream open while the page is hidden (6 connections per host)', () => {
    const page = loadPage();

    page.setVisibility('hidden');
    assert.equal(page.openStreams().length, 0);

    page.setVisibility('visible');
    assert.equal(page.openStreams().length, 1);
  });

  it('connects only once shown, when it loads in a background tab', () => {
    const page = loadPage({ visibilityState: 'hidden' });

    assert.equal(page.streams.length, 0);

    page.setVisibility('visible');
    assert.equal(page.openStreams().length, 1);
  });

  it('reloads a page shown again if it is stale by then', () => {
    const page = loadPage();

    page.setVisibility('hidden');
    page.setVisibility('visible');
    // NOTE: the server sends its latest event to each new connection
    page.openStreams()[0].send('server', { phase: 'ready', generation: 'g2' });
    assert.equal(page.reloads, 1);
  });

  it('reconnects a page restored from the back/forward cache', () => {
    const page = loadPage();

    page.listeners.pagehide();
    assert.equal(page.openStreams().length, 0);

    page.listeners.pageshow();
    assert.equal(page.openStreams().length, 1);
  });

  it('reloads a status page (no generation) once a render process serves', () => {
    const page = loadPage({ pageGeneration: '' });

    page.streams[0].send('server', { phase: 'ready', generation: 'g1' });
    assert.equal(page.reloads, 1);
  });
});
