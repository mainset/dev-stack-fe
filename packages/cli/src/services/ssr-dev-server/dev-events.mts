import type { IncomingMessage, ServerResponse } from 'http';

import { SSR_DEV__EVENTS_PATH } from './ssr-dev-protocol.mjs';

// NOTE: a comment line now and then keeps idle connections open through
// proxies that close them (Traefik, Caddy in the Docker setups)
const HEARTBEAT_INTERVAL_MS = 15_000;
// NOTE: how soon an EventSource reconnects once the stream drops
const RECONNECT_DELAY_MS = 1_000;

/**
 * Server-sent events to every subscriber: browsers and the dev servers of
 * other apps. Each event name keeps its latest value, which a new subscriber
 * receives first: a page that connects late still learns it is stale, and a
 * dev server reconnecting after a restart still learns what was built.
 */
class DevEvents {
  private readonly subscribers = new Set<ServerResponse>();
  private readonly latestDataByEvent = new Map<string, string>();

  constructor() {
    setInterval(() => {
      this.subscribers.forEach((res) => res.write(': ping\n\n'));
    }, HEARTBEAT_INTERVAL_MS).unref();
  }

  subscribe(req: IncomingMessage, res: ServerResponse) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // NOTE: nginx-style proxies buffer responses unless told not to
      'X-Accel-Buffering': 'no',
    });
    res.write(`retry: ${RECONNECT_DELAY_MS}\n\n`);

    this.latestDataByEvent.forEach((data, event) =>
      res.write(DevEvents.format(event, data)),
    );

    this.subscribers.add(res);
    req.on('close', () => this.subscribers.delete(res));
  }

  /** Sends {payload} as {event}, unless it equals the latest one. */
  publish(event: string, payload: unknown) {
    const data = JSON.stringify(payload);

    if (this.latestDataByEvent.get(event) === data) {
      return;
    }

    this.latestDataByEvent.set(event, data);
    this.subscribers.forEach((res) => res.write(DevEvents.format(event, data)));
  }

  private static format(event: string, data: string) {
    return `event: ${event}\ndata: ${data}\n\n`;
  }
}

// NOTE: plain ES5 — it runs as is in any browser the app supports, with no
// build step. Each page carries the generation that rendered it
// ({createSSRDevClientTag}); once the server serves another, the page is
// stale and reloads. A failed build is reported in the console: the page
// keeps working on the previous build meanwhile.
//
// Only a visible page keeps the event stream open: over HTTP/1.1 a browser
// opens at most 6 connections to one host, and every open stream holds one,
// so a few background tabs would stall every other request to the dev
// server. A page shown again reconnects, gets the latest event at once, and
// reloads if it is stale.
const DEV_CLIENT_SCRIPT = `(function () {
  var script = document.currentScript;
  var pageGeneration = script ? script.getAttribute('data-generation') : null;
  var reportedMessage = null;
  var events = null;

  function disconnect() {
    if (events) {
      events.close();
      events = null;
    }
  }

  function handleServerEvent(event) {
    var server = JSON.parse(event.data);

    if (server.phase === 'building') {
      return;
    }

    if (server.generation && server.generation !== pageGeneration) {
      disconnect();
      window.location.reload();
      return;
    }

    if (server.phase === 'failed' && server.message !== reportedMessage) {
      console.error('[mainset dev server] ' + server.message);
    }

    reportedMessage = server.phase === 'failed' ? server.message : null;
  }

  function connect() {
    if (events || document.visibilityState === 'hidden') {
      return;
    }

    events = new EventSource(${JSON.stringify(SSR_DEV__EVENTS_PATH)});
    events.addEventListener('server', handleServerEvent);
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      disconnect();
    } else {
      connect();
    }
  });
  // NOTE: a page restored from the back/forward cache lost its stream
  window.addEventListener('pagehide', disconnect);
  window.addEventListener('pageshow', connect);

  connect();
})();
`;

function sendDevClientScript(res: ServerResponse) {
  res.writeHead(200, {
    'Content-Type': 'text/javascript; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(DEV_CLIENT_SCRIPT);
}

export { DEV_CLIENT_SCRIPT, DevEvents, sendDevClientScript };
