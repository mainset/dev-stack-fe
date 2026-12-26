// Follows the builds of the dev servers this server's code loads at runtime
// (its "upstreams": a Module Federation host's remotes), through their
// `build` events. The dev server holds requests, and the start of a render
// process, while one rebuilds or its dev server is likely starting, and starts
// a new render process once one has rebuilt. One that stays unreachable is
// waited for a while only: an app runs even while an upstream is down, and
// two apps that follow each other never wait for each other for good.
//
// NOTE: only the direct upstreams: a remote's own remotes are not followed.
// They are loaded again whenever this server or the remote reloads.
import {
  type SSRDevBuildEvent,
  type SSRDevUpstream,
  SSR_DEV__EVENTS_PATH,
} from './ssr-dev-protocol.mjs';

type UpstreamPhase =
  /** Not connected, for less than {connectWaitMs}: likely starting. */
  | 'connecting'
  /** Not connected for longer: not started, or stopped. Still retried. */
  | 'unavailable'
  | 'building'
  | 'built'
  | 'failed'
  /** Serves the file but no build events (not a mainset dev server, a CDN). */
  | 'static';

interface UpstreamBuild {
  readonly name: string;
  readonly phase: UpstreamPhase;
  /** The last successful build, `null` until there is one. */
  readonly builtHash: string | null;
  readonly message?: string | undefined;
}

interface UpstreamTiming {
  reconnectInitialDelayMs: number;
  reconnectMaxDelayMs: number;
  /**
   * How long an upstream that isn't reachable is waited for: its dev server
   * opens its port only after its first build, which apps started together
   * (`pnpm --parallel dev`) wait for here.
   */
  connectWaitMs: number;
}

const DEFAULT_TIMING: UpstreamTiming = {
  reconnectInitialDelayMs: 500,
  reconnectMaxDelayMs: 5_000,
  connectWaitMs: 30_000,
};

const PROBE__TIMEOUT_MS = 2_000;
// NOTE: never changes: a static upstream never asks for a reload
const STATIC_UPSTREAM_HASH = 'static';

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timeout = setTimeout(resolve, ms);

    signal.addEventListener('abort', () => {
      clearTimeout(timeout);
      resolve();
    });
  });

// Server-sent events from a response body: each `event:` with its `data:`.
async function* readServerSentEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<{ event: string; data: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  let event = 'message';
  let dataLines: string[] = [];

  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();

    if (done) {
      return;
    }

    buffered += decoder.decode(value, { stream: true });

    const lines = buffered.split(/\r?\n/u);
    buffered = lines.pop() ?? '';

    for (const line of lines) {
      if (line === '') {
        if (dataLines.length) {
          yield { event, data: dataLines.join('\n') };
        }

        event = 'message';
        dataLines = [];
      } else if (line.startsWith('event:')) {
        event = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).replace(/^ /u, ''));
      }
      // NOTE: comments (`: ping`) and `retry:` need nothing
    }
  }
}

const isReachable = async (url: string, signal: AbortSignal) => {
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.any([signal, AbortSignal.timeout(PROBE__TIMEOUT_MS)]),
    });

    return response.ok;
  } catch {
    return false;
  }
};

class FollowedUpstream implements UpstreamBuild {
  readonly name: string;
  phase: UpstreamPhase = 'connecting';
  builtHash: string | null = null;
  message?: string | undefined;
  private readonly url: string;
  private readonly eventsUrl: string;
  private readonly abortController = new AbortController();
  private readonly onChange: () => void;
  private readonly timing: UpstreamTiming;
  private connectWaitTimeout: NodeJS.Timeout | null = null;

  constructor(
    { name, url }: SSRDevUpstream,
    onChange: () => void,
    timing: UpstreamTiming,
  ) {
    this.name = name;
    this.timing = timing;
    this.url = url;
    this.eventsUrl = new URL(SSR_DEV__EVENTS_PATH, url).href;
    this.onChange = onChange;

    this.waitForConnection();
    this.follow().catch((error: unknown) => {
      console.error(
        `[mainset cli][ssr-dev-server] Stopped following "${name}":`,
        error,
      );
    });
  }

  stop() {
    this.abortController.abort();
    this.stopWaitingForConnection();
  }

  private async follow() {
    const { signal } = this.abortController;
    let reconnectDelay = this.timing.reconnectInitialDelayMs;
    let hasReportedWaiting = false;

    while (!signal.aborted) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const response = await fetch(this.eventsUrl, {
          headers: { Accept: 'text/event-stream' },
          signal,
        });

        const isEventStream = response.headers
          .get('content-type')
          ?.startsWith('text/event-stream');

        if (!response.ok || !isEventStream || !response.body) {
          // eslint-disable-next-line no-await-in-loop
          await response.body?.cancel();

          // NOTE: answers, but not with build events: a server that isn't a
          // mainset dev server. If it serves the file, use it as it is.
          // eslint-disable-next-line no-await-in-loop
          if (await isReachable(this.url, signal)) {
            this.becomeStatic();

            return;
          }

          throw new Error(`no build events at ${this.eventsUrl}`);
        }

        reconnectDelay = this.timing.reconnectInitialDelayMs;
        hasReportedWaiting = false;
        this.stopWaitingForConnection();

        // eslint-disable-next-line no-await-in-loop
        for await (const { event, data } of readServerSentEvents(
          response.body,
        )) {
          if (event === 'build') {
            this.applyBuildEvent(JSON.parse(data) as SSRDevBuildEvent);
          }
        }
      } catch {
        // NOTE: refused, reset or aborted: handled below like a closed stream
      }

      if (signal.aborted) {
        return;
      }

      // NOTE: the stream ended: the upstream's dev server stopped or
      // restarted. The next connection says what it built since.
      if (this.builtHash === null && !hasReportedWaiting) {
        console.log(
          `[mainset cli][ssr-dev-server] Waiting for the dev server of "${this.name}" (${new URL(this.url).origin}) ...`,
        );
        hasReportedWaiting = true;
      }

      this.waitForConnection();

      // eslint-disable-next-line no-await-in-loop
      await sleep(reconnectDelay, signal);
      reconnectDelay = Math.min(
        reconnectDelay * 2,
        this.timing.reconnectMaxDelayMs,
      );
    }
  }

  private applyBuildEvent(buildEvent: SSRDevBuildEvent) {
    if (buildEvent.phase === 'built') {
      this.builtHash = buildEvent.hash;
    }

    this.message =
      buildEvent.phase === 'failed' ? buildEvent.message : undefined;
    this.setPhase(buildEvent.phase, { force: buildEvent.phase === 'built' });
  }

  // NOTE: not connected: waited for a while, then no longer (see
  // {connectWaitMs}). Kept as is while it already waits, or no longer does.
  private waitForConnection() {
    if (this.connectWaitTimeout || this.phase === 'unavailable') {
      return;
    }

    this.setPhase('connecting');
    this.connectWaitTimeout = setTimeout(() => {
      this.connectWaitTimeout = null;
      console.log(
        `[mainset cli][ssr-dev-server] The dev server of "${this.name}" (${new URL(this.url).origin}) is not reachable: going on without it, and starting again once it has built.`,
      );
      this.setPhase('unavailable');
    }, this.timing.connectWaitMs);
  }

  private stopWaitingForConnection() {
    if (this.connectWaitTimeout) {
      clearTimeout(this.connectWaitTimeout);
      this.connectWaitTimeout = null;
    }
  }

  private becomeStatic() {
    this.stopWaitingForConnection();
    console.log(
      `[mainset cli][ssr-dev-server] "${this.name}" (${new URL(this.url).origin}) is not a mainset dev server: this server won't reload when it changes.`,
    );
    this.builtHash = STATIC_UPSTREAM_HASH;
    this.setPhase('static');
  }

  private setPhase(phase: UpstreamPhase, { force = false } = {}) {
    if (this.phase === phase && !force) {
      return;
    }

    this.phase = phase;
    this.onChange();
  }
}

/** The upstreams named by the latest build, each followed until it's no longer named. */
class UpstreamBuilds {
  private readonly followedByUrl = new Map<string, FollowedUpstream>();
  private readonly onChange: () => void;
  private readonly timing: UpstreamTiming;

  constructor(onChange: () => void, timing: Partial<UpstreamTiming> = {}) {
    this.onChange = onChange;
    this.timing = { ...DEFAULT_TIMING, ...timing };
  }

  /** Follows exactly {upstreams}: new ones start, ones no longer named stop. */
  follow(upstreams: SSRDevUpstream[]) {
    const urls = new Set(upstreams.map(({ url }) => url));
    let hasChanged = false;

    this.followedByUrl.forEach((followed, url) => {
      if (!urls.has(url)) {
        followed.stop();
        this.followedByUrl.delete(url);
        hasChanged = true;
      }
    });

    upstreams.forEach((upstream) => {
      if (!this.followedByUrl.has(upstream.url)) {
        this.followedByUrl.set(
          upstream.url,
          new FollowedUpstream(upstream, this.onChange, this.timing),
        );
        hasChanged = true;
      }
    });

    if (hasChanged) {
      this.onChange();
    }
  }

  list(): UpstreamBuild[] {
    return [...this.followedByUrl.values()];
  }
}

export { readServerSentEvents, UpstreamBuilds };
export type { UpstreamBuild, UpstreamPhase, UpstreamTiming };
