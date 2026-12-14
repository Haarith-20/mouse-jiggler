export interface WakeLockSnapshot {
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  wakeLockError: string | null;
  webLockActive: boolean;
  visibilityState: DocumentVisibilityState;
}

type SnapshotListener = (snapshot: WakeLockSnapshot) => void;

/**
 * Manages the Screen Wake Lock API and Chromium Web Locks anti-freeze guard.
 */
export class WakeLockManager {
  private sentinel: WakeLockSentinel | null = null;
  private enabled = false;
  private useWakeLock = true;
  private useAntiFreeze = true;
  private webLockRelease: (() => void) | null = null;
  private webLockActive = false;
  private lastError: string | null = null;
  private listeners = new Set<SnapshotListener>();

  constructor() {
    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
  }

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'wakeLock' in navigator && !!navigator.wakeLock;
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): WakeLockSnapshot {
    return {
      wakeLockSupported: this.isSupported(),
      wakeLockActive: this.sentinel !== null && !this.sentinel.released,
      wakeLockError: this.lastError,
      webLockActive: this.webLockActive,
      visibilityState: typeof document !== 'undefined' ? document.visibilityState : 'visible',
    };
  }

  public async start(options: { useWakeLock: boolean; useAntiFreeze: boolean }): Promise<void> {
    this.enabled = true;
    this.useWakeLock = options.useWakeLock;
    this.useAntiFreeze = options.useAntiFreeze;
    this.lastError = null;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    if (this.useAntiFreeze) {
      this.acquireWebLock();
    }

    if (this.useWakeLock) {
      await this.acquireWakeLock();
    }

    this.emit();
  }

  public async stop(): Promise<void> {
    this.enabled = false;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }

    if (this.sentinel && !this.sentinel.released) {
      try {
        await this.sentinel.release();
      } catch {
        // Ignore release errors when browser already released the sentinel.
      }
    }
    this.sentinel = null;
    this.releaseWebLock();
    this.lastError = null;
    this.emit();
  }

  public async updateOptions(options: { useWakeLock: boolean; useAntiFreeze: boolean }): Promise<void> {
    this.useWakeLock = options.useWakeLock;
    this.useAntiFreeze = options.useAntiFreeze;

    if (!this.enabled) return;

    if (this.useAntiFreeze && !this.webLockActive) {
      this.acquireWebLock();
    } else if (!this.useAntiFreeze && this.webLockActive) {
      this.releaseWebLock();
    }

    if (this.useWakeLock && (!this.sentinel || this.sentinel.released)) {
      await this.acquireWakeLock();
    } else if (!this.useWakeLock && this.sentinel && !this.sentinel.released) {
      await this.sentinel.release().catch(() => undefined);
      this.sentinel = null;
    }

    this.emit();
  }

  private async acquireWakeLock(): Promise<void> {
    if (!this.isSupported()) {
      this.lastError = 'Screen Wake Lock API is not supported in this browser.';
      return;
    }

    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }

    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (!this.enabled || !this.useWakeLock) {
        await sentinel.release().catch(() => undefined);
        return;
      }

      this.sentinel = sentinel;
      this.lastError = null;
      sentinel.addEventListener('release', () => {
        if (this.sentinel === sentinel) {
          this.sentinel = null;
          this.emit();
        }
      });
    } catch (err) {
      this.sentinel = null;
      this.lastError = err instanceof Error ? err.message : 'Unable to acquire Screen Wake Lock.';
    }
  }

  private acquireWebLock(): void {
    if (this.webLockActive) return;
    if (typeof navigator === 'undefined' || !('locks' in navigator) || !navigator.locks) {
      return;
    }

    this.webLockActive = true;
    navigator.locks
      .request('mouse-jiggler-keepalive', () => {
        return new Promise<void>((resolve) => {
          this.webLockRelease = resolve;
        });
      })
      .catch(() => {
        this.webLockActive = false;
        this.webLockRelease = null;
        this.emit();
      });
  }

  private releaseWebLock(): void {
    if (this.webLockRelease) {
      this.webLockRelease();
      this.webLockRelease = null;
    }
    this.webLockActive = false;
  }

  private async handleVisibilityChange(): Promise<void> {
    if (this.enabled && this.useWakeLock && document.visibilityState === 'visible') {
      await this.acquireWakeLock();
    }
    this.emit();
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((listener) => listener(snap));
  }
}
