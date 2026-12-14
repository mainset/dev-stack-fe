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
  SSR_DEV__GENERATION_ENV,
  isSSRDevRenderListeningMessage,
} from './ssr-dev-protocol.mjs';

// NOTE: how long a replaced process may finish the requests it holds (a slow
// render, a proxied WebSocket) before it is stopped anyway
const RETIRE__GRACE_PERIOD_MS = 10_000;

// NOTE: stopped with this process however it exits. A render process also
// exits by itself when the IPC channel closes (see ssr-dev-render.mts), which
// covers this process being killed outright.
const runningChildren = new Set<ChildProcess>();

process.on('exit', () => {
  runningChildren.forEach((child) => child.kill());
});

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
  private readonly child: ChildProcess;
  private inFlightCount = 0;
  private isRetired = false;

  private constructor(
    child: ChildProcess,
    generation: string,
    { port, listenPort }: { port: number; listenPort: number },
  ) {
    this.child = child;
    this.generation = generation;
    this.target = `http://127.0.0.1:${port}`;
    this.listenPort = listenPort;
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
        env: { ...process.env, [SSR_DEV__GENERATION_ENV]: generation },
        stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
      },
    );

    runningChildren.add(child);
    child.once('exit', () => runningChildren.delete(child));

    return new Promise((resolve, reject) => {
      const handleMessage = (message: unknown) => {
        if (!isSSRDevRenderListeningMessage(message)) {
          return;
        }

        cleanUp();
        resolve(new RenderProcess(child, generation, message));
      };

      const handleExit = (
        code: number | null,
        signal: NodeJS.Signals | null,
      ) => {
        cleanUp();
        reject(
          new Error(
            `the SSR server exited before it was ready (${signal ?? `code ${code}`})`,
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
  onCrash(listener: (code: number | null) => void) {
    this.child.once('exit', (code) => {
      if (!this.isRetired) {
        listener(code);
      }
    });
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

  /** Replaced by a newer build: stops once its requests are done. */
  retire() {
    this.isRetired = true;

    if (this.inFlightCount === 0) {
      this.stop();

      return;
    }

    setTimeout(() => this.stop(), RETIRE__GRACE_PERIOD_MS).unref();
  }

  private stop() {
    if (this.child.exitCode === null && this.child.signalCode === null) {
      this.child.kill();
    }
  }
}

export { RenderProcess };
