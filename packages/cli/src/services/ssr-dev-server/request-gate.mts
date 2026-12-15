/** Lets requests through once it's open; until then they wait (at most {timeoutMs}). */
class RequestGate {
  private isOpen = false;
  private readonly waiting = new Set<() => void>();

  setOpen(isOpen: boolean) {
    this.isOpen = isOpen;

    if (isOpen) {
      this.waiting.forEach((release) => release());
    }
  }

  wait(timeoutMs: number): Promise<void> {
    if (this.isOpen) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      const release = () => {
        clearTimeout(timeout);
        this.waiting.delete(release);
        resolve();
      };

      const timeout = setTimeout(release, timeoutMs);

      this.waiting.add(release);
    });
  }
}

export { RequestGate };
