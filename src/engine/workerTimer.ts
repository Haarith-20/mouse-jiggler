const WORKER_SOURCE = `
let timerId = null;
self.onmessage = (event) => {
  const { type, intervalMs } = event.data || {};
  if (type === 'start') {
    if (timerId !== null) clearInterval(timerId);
    const ms = Math.max(100, Number(intervalMs) || 500);
    timerId = setInterval(() => {
      self.postMessage({ type: 'tick', now: Date.now() });
    }, ms);
  } else if (type === 'stop') {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }
};
`;

/**
 * Unthrottled background ticker using an inline Web Worker with a setInterval fallback.
 */
export class WorkerTimer {
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private fallbackId: ReturnType<typeof setInterval> | null = null;
  private usingWorker = false;

  public isUsingWorker(): boolean {
    return this.usingWorker;
  }

  public start(intervalMs: number, onTick: (now: number) => void): void {
    this.stop();

    if (
      typeof Worker !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        const worker = new Worker(url);
        worker.onmessage = (event: MessageEvent<{ type?: string; now?: number }>) => {
          if (event.data?.type === 'tick') {
            onTick(event.data.now ?? Date.now());
          }
        };
        worker.postMessage({ type: 'start', intervalMs });
        this.worker = worker;
        this.workerUrl = url;
        this.usingWorker = true;
        return;
      } catch {
        // Fallback to window timer if Worker construction is blocked by CSP or environment.
      }
    }

    this.usingWorker = false;
    this.fallbackId = setInterval(() => {
      onTick(Date.now());
    }, Math.max(100, intervalMs));
  }

  public stop(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'stop' });
        this.worker.terminate();
      } catch {
        // Ignore termination errors.
      }
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    if (this.fallbackId !== null) {
      clearInterval(this.fallbackId);
      this.fallbackId = null;
    }
    this.usingWorker = false;
  }
}
