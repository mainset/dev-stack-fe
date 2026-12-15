// `ms-cli web-app --exec serve --inspect`: the inspector of the render
// process that serves, on one port across rebuilds.
//
// NOTE: the port is held by one render process at a time: the new one opens
// it once the previous holder has exited (a retired process may finish its
// requests first). Debuggers reattach to the same port.
import type { SSRDevInspectAddress } from './ssr-dev-protocol.mjs';

interface InspectableProcess {
  /** Settles once the process has exited. */
  readonly exited: Promise<void>;
  openInspector(address: SSRDevInspectAddress): void;
}

class InspectorHandover<Process extends InspectableProcess> {
  private readonly address: SSRDevInspectAddress;
  private readonly isServing: (process: Process) => boolean;
  // NOTE: the process whose inspector is open
  private holder: Process | null = null;

  constructor(
    address: SSRDevInspectAddress,
    isServing: (process: Process) => boolean,
  ) {
    this.address = address;
    this.isServing = isServing;
  }

  /** Opens {process}'s inspector once the port is free, if it still serves then. */
  handOver(process: Process): Promise<void> {
    const holderExited = this.holder?.exited ?? Promise.resolve();

    return holderExited.then(() => {
      // NOTE: a newer one took over meanwhile: it opens the inspector instead
      if (this.isServing(process)) {
        this.holder = process;
        process.openInspector(this.address);
      }
    });
  }
}

export { InspectorHandover };
export type { InspectableProcess };
