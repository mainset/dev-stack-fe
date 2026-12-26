// One build's server: the production SSR server (../ssr-server/ssr-server.mts)
// in a child process, listening on a free loopback port, behind the dev server.
//
// NOTE: why a fresh process per build, instead of re-importing the compiled
// config into one long-lived process (what the dev server used to do):
// - nothing survives from the previous build. Module Federation keeps every
//   loaded remote in {globalThis}, so a re-imported host still rendered the
//   remote's old code; a new process loads the current one.
// - nothing piles up. Node never evicts an ESM module, so every re-import
//   (a cache-busting `?t=` URL) kept a whole copy of the app for the life of
//   the process; an exited process frees all of it.
// - it runs exactly as in production, the same entry, the same globals.
import { type ChildProcess, fork } from 'child_process';

import {
  type SSRDevInspectAddress,
  type SSRDevRenderInspectMessage,
  type SSRDevRenderListeningMessage,
  SSR_DEV__GENERATION_ENV,
  isSSRDevRenderListeningMessage,
} from './ssr-dev-protocol.mjs';

// NOTE: how long a replaced process may finish the requests it holds (a slow
// render, a proxied WebSocket) before it is stopped anyway
const DEFAULT_RETIRE_GRACE_PERIOD_MS = 10_000;

// NOTE: stopped with this process however it exits. A render process also
// exits by itself when the IPC channel closes (see ssr-dev-render.mts), which
// covers this process being killed outright.
const runningChildren = new Set<ChildProcess>();

process.on('exit', () => {
  runningChildren.forEach((child) => child.kill());
});

// NOTE: a child inherits this process's inspector flags (its execArgv and
// NODE_OPTIONS), and would try to take the port this process holds, or the
// previous render process does. It runs without them: the dev server opens a
// render process's inspector itself ({openInspector}).
const INSPECTOR_FLAG =
  /^--(?:inspect|inspect-brk|inspect-wait|inspect-port|debug-port)(?:=|$)/u;
// NOTE: the ones whose value may follow as the next argument
const INSPECTOR_FLAG_WITH_VALUE = /^--(?:inspect-port|debug-port)$/u;

function withoutInspectorFlags(args: string[]): string[] {
  let skipsValue = false;

  return args.filter((arg) => {
    if (skipsValue) {
      skipsValue = false;

      return false;
    }

    skipsValue = INSPECTOR_FLAG_WITH_VALUE.test(arg);

    return !INSPECTOR_FLAG.test(arg);
  });
}

const splitNodeOptions = (nodeOptions: string | undefined) =>
  nodeOptions?.trim().split(/\s+/u).filter(Boolean) ?? [];

const childExecArgv = withoutInspectorFlags(process.execArgv);
const childNodeOptions = splitNodeOptions(process.env.NODE_OPTIONS);
const childNodeOptionsWithoutInspector =
  withoutInspectorFlags(childNodeOptions);

/** Whether this process runs with inspector flags its render processes drop. */
const hasDroppedInspectorFlags =
  childExecArgv.length !== process.execArgv.length ||
  childNodeOptionsWithoutInspector.length !== childNodeOptions.length;

function createChildEnv(generation: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    [SSR_DEV__GENERATION_ENV]: generation,
  };

  // NOTE: rewritten only when it has an inspector flag: as is otherwise
  if (childNodeOptionsWithoutInspector.length !== childNodeOptions.length) {
    env.NODE_OPTIONS = childNodeOptionsWithoutInspector.join(' ');
  }

  return env;
}

let generationCount = 0;

// NOTE: unique across restarts of the dev server too: a page rendered before
// a restart is stale after it
function createGeneration() {
  generationCount += 1;

  return `${Date.now().toString(36)}-${generationCount}`;
}

interface StartRenderProcessOptions {
  ssrServerEntryPath: string;
  ssrServerConfigPath: string;
}

class RenderProcess {
  /** The id of the build it serves: it marks every page it renders. */
  readonly generation: string;
  /** Where to forward requests to. */
  readonly target: string;
  /** The port the app's config asks for. */
  readonly listenPort: number;
  /** The address the app's config asks for. Default: every address. */
  readonly listenHost: string | undefined;
  /** Settles once the process has exited, however it exits. */
  readonly exited: Promise<void>;
  private readonly child: ChildProcess;
  private readonly readyAt = Date.now();
  private inFlightCount = 0;
  private isRetired = false;

  private constructor(
    child: ChildProcess,
    generation: string,
    exited: Promise<void>,
    {
      port,
      listenPort,
      listenHost,
    }: Omit<SSRDevRenderListeningMessage, 'type'>,
  ) {
    this.child = child;
    this.generation = generation;
    this.exited = exited;
    this.target = `http://127.0.0.1:${port}`;
    this.listenPort = listenPort;
    this.listenHost = listenHost;
  }

  /** How long it has accepted requests. */
  get uptimeMs() {
    return Date.now() - this.readyAt;
  }

  /** Resolves once it accepts requests; rejects if it exits before that. */
  static start({
    ssrServerEntryPath,
    ssrServerConfigPath,
  }: StartRenderProcessOptions): Promise<RenderProcess> {
    const generation = createGeneration();

    const child = fork(
      ssrServerEntryPath,
      ['--ssrServerConfig', ssrServerConfigPath],
      {
        env: createChildEnv(generation),
        execArgv: childExecArgv,
        stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
      },
    );

    runningChildren.add(child);

    const exited = new Promise<void>((resolve) => {
      child.once('exit', () => {
        runningChildren.delete(child);
        resolve();
      });
    });

    return new Promise((resolve, reject) => {
      const handleMessage = (message: unknown) => {
        if (!isSSRDevRenderListeningMessage(message)) {
          return;
        }

        cleanUp();
        resolve(new RenderProcess(child, generation, exited, message));
      };

      const handleExit = (
        code: number | null,
        signal: NodeJS.Signals | null,
      ) => {
        cleanUp();
        reject(
          new Error(
            `The SSR server exited before it was ready (${signal ?? `code ${code}`})`,
          ),
        );
      };

      const handleError = (error: Error) => {
        cleanUp();
        child.kill();
        reject(error);
      };

      const cleanUp = () => {
        child.off('message', handleMessage);
        child.off('exit', handleExit);
        child.off('error', handleError);
      };

      child.on('message', handleMessage);
      child.once('exit', handleExit);
      child.once('error', handleError);
    });
  }

  /** Calls {listener} if it exits while still serving: it crashed. */
  onCrash(listener: (reason: string) => void) {
    this.child.once('exit', (code, signal) => {
      if (!this.isRetired) {
        listener(signal ?? `code ${code}`);
      }
    });
  }

  /** Opens its inspector at {address}: the port must be free by now. */
  openInspector(address: SSRDevInspectAddress) {
    if (this.child.connected) {
      const message: SSRDevRenderInspectMessage = {
        type: 'inspect',
        ...address,
      };

      this.child.send(message);
    }
  }

  /** Counts a request (or a WebSocket) it serves until {stream} closes. */
  track(stream: { once(event: 'close', listener: () => void): unknown }) {
    this.inFlightCount += 1;

    stream.once('close', () => {
      this.inFlightCount -= 1;

      if (this.isRetired && this.inFlightCount === 0) {
        this.stop();
      }
    });
  }

  /** Replaced by a newer build: stops once its requests are done (or after {gracePeriodMs}). */
  retire(gracePeriodMs = DEFAULT_RETIRE_GRACE_PERIOD_MS) {
    this.isRetired = true;

    if (this.inFlightCount === 0) {
      this.stop();

      return;
    }

    setTimeout(() => this.stop(), gracePeriodMs).unref();
  }

  private stop() {
    if (this.child.exitCode === null && this.child.signalCode === null) {
      this.child.kill();
    }
  }
}

export { hasDroppedInspectorFlags, RenderProcess, withoutInspectorFlags };
