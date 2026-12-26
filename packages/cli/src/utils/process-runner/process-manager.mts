import { type ChildProcess } from 'child_process';

import { initProcessCatchErrorLogger } from './process-runner.mjs';

class ProcessManager {
  private static instance: ProcessManager;
  private processes: Set<ChildProcess>;

  private constructor() {
    this.processes = new Set();
    this.setupCleanupHandlers();
  }

  static getInstance(): ProcessManager {
    ProcessManager.instance ||= new ProcessManager();
    return ProcessManager.instance;
  }

  private setupCleanupHandlers(): void {
    process.on('SIGINT', () => this.cleanupOnSignal('SIGINT'));
    process.on('SIGTERM', () => this.cleanupOnSignal('SIGTERM'));
    process.on('uncaughtException', (error) => {
      console.error('Uncaught Exception:', error);
      // NOTE: with a code, or a crash passes for a success (in CI, in Docker)
      this.cleanup('uncaughtException', 1);
    });
    // NOTE: covers every other way out — {runStreamingCommand} exiting because
    // ONE child exited (e.g. the SSR server failed to bind its port), an
    // unhandled rejection, a plain {process.exit()}. Without it the remaining
    // children (e.g. {webpack --watch}) outlived this process, detached from
    // any terminal and still writing into {dist}.
    process.on('exit', () => this.killTrackedProcesses());
  }

  private killTrackedProcesses(): void {
    this.processes.forEach((proc) => {
      if (!proc.killed) {
        proc.kill('SIGTERM');
      }
    });
    this.processes.clear();
  }

  private cleanup(reason: string, exitCode?: number): void {
    console.log(`\nCleaning up processes (signal: ${reason})...`);
    this.killTrackedProcesses();
    process.exit(exitCode);
  }

  private cleanupOnSignal(signal: string): void {
    // NOTE: after the other listeners of the signal, which came later than this
    // one: webpack runs in this process in the SSR dev server, and its plugins
    // stop the processes they started (Module Federation's type workers) here
    setImmediate(() => this.cleanup(signal));
  }

  trackProcess(proc: ChildProcess): void {
    this.processes.add(proc);

    proc.on('exit', () => {
      this.processes.delete(proc);
    });

    proc.on('error', (error) => {
      initProcessCatchErrorLogger('ProcessManager.trackProcess', error);
      this.processes.delete(proc);
    });
  }

  getRunningProcessesCount(): number {
    return this.processes.size;
  }
}

const processManager = ProcessManager.getInstance();

export { processManager };
