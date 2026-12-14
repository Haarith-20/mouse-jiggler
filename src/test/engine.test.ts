import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputSimulator } from '../engine/inputSimulator';
import { MediaFallbackManager } from '../engine/mediaFallback';
import { PipController } from '../engine/pipController';
import { WakeLockManager } from '../engine/wakeLockManager';
import { WorkerTimer } from '../engine/workerTimer';

describe('WakeLockManager', () => {
  const originalWakeLock = Object.getOwnPropertyDescriptor(navigator, 'wakeLock');
  const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');

  afterEach(() => {
    if (originalWakeLock) {
      Object.defineProperty(navigator, 'wakeLock', originalWakeLock);
    } else {
      Reflect.deleteProperty(navigator, 'wakeLock');
    }
    if (originalLocks) {
      Object.defineProperty(navigator, 'locks', originalLocks);
    } else {
      Reflect.deleteProperty(navigator, 'locks');
    }
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
  });

  it('acquires Screen Wake Lock and Web Lock, and re-acquires on visibilitychange', async () => {
    const releaseListeners: Array<() => void> = [];
    let released = false;
    const releaseMock = vi.fn(async () => {
      released = true;
      releaseListeners.forEach((fn) => fn());
    });

    const requestMock = vi.fn(async () => ({
      get released() {
        return released;
      },
      type: 'screen',
      addEventListener: (_evt: string, cb: () => void) => {
        releaseListeners.push(cb);
      },
      removeEventListener: vi.fn(),
      release: releaseMock,
      onrelease: null,
    }));

    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: requestMock },
    });

    const lockReqMock = vi.fn(
      (_name: string, cb: () => Promise<void>) => cb(),
    );
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: lockReqMock },
    });

    const mgr = new WakeLockManager();
    await mgr.start({ useWakeLock: true, useAntiFreeze: true });

    expect(requestMock).toHaveBeenCalledWith('screen');
    expect(lockReqMock).toHaveBeenCalledTimes(1);
    expect(mgr.getSnapshot().wakeLockActive).toBe(true);
    expect(mgr.getSnapshot().webLockActive).toBe(true);

    // Simulate OS releasing lock when tab is hidden, then tab becoming visible again.
    released = true;
    releaseListeners.forEach((fn) => fn());
    expect(mgr.getSnapshot().wakeLockActive).toBe(false);

    released = false;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    await Promise.resolve();

    expect(requestMock).toHaveBeenCalledTimes(2);
    expect(mgr.getSnapshot().wakeLockActive).toBe(true);

    await mgr.stop();
    expect(releaseMock).toHaveBeenCalled();
    expect(mgr.getSnapshot().wakeLockActive).toBe(false);
    expect(mgr.getSnapshot().webLockActive).toBe(false);
  });

  it('reports unsupported Wake Lock cleanly without throwing', async () => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    const mgr = new WakeLockManager();
    await mgr.start({ useWakeLock: true, useAntiFreeze: false });

    const snap = mgr.getSnapshot();
    expect(snap.wakeLockSupported).toBe(false);
    expect(snap.wakeLockActive).toBe(false);
    expect(snap.wakeLockError).toContain('not supported');
    await mgr.stop();
  });
});

describe('InputSimulator', () => {
  it('dispatches mouse-only, keyboard-only, and combined pulses accurately', () => {
    const sim = new InputSimulator();
    const stage = document.createElement('div');
    const sentinel = document.createElement('div');
    document.body.append(stage, sentinel);

    const mouseEvents: MouseEvent[] = [];
    const keyDowns: KeyboardEvent[] = [];
    const keyUps: KeyboardEvent[] = [];

    stage.addEventListener('mousemove', (e) => mouseEvents.push(e));
    document.body.addEventListener('keydown', (e) => keyDowns.push(e));
    document.body.addEventListener('keyup', (e) => keyUps.push(e));

    const p1 = sim.triggerPulse('mouse', 'F15', stage, sentinel);
    expect(p1.kind).toBe('mouse');
    expect(p1.key).toBeUndefined();
    expect(mouseEvents).toHaveLength(1);
    expect(keyDowns).toHaveLength(0);
    expect(sentinel.scrollTop).toBe(1);

    const p2 = sim.triggerPulse('keyboard', 'Shift', stage, sentinel);
    expect(p2.kind).toBe('keyboard');
    expect(p2.key).toBe('Shift');
    expect(p2.dx).toBe(0);
    expect(mouseEvents).toHaveLength(1);
    expect(keyDowns).toHaveLength(1);
    expect(keyUps).toHaveLength(1);
    expect(keyDowns[0].key).toBe('Shift');

    const p3 = sim.triggerPulse('both', 'ScrollLock', stage, sentinel);
    expect(p3.kind).toBe('both');
    expect(p3.key).toBe('ScrollLock');
    expect(mouseEvents).toHaveLength(2);
    expect(keyDowns).toHaveLength(2);
    expect(sentinel.scrollTop).toBe(0);

    stage.remove();
    sentinel.remove();
  });
});

describe('WorkerTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ticks on schedule and stops cleanly via fallback interval', () => {
    const timer = new WorkerTimer();
    const ticks: number[] = [];

    timer.start(250, (now) => ticks.push(now));
    vi.advanceTimersByTime(1000);
    expect(ticks.length).toBeGreaterThanOrEqual(4);

    const countBeforeStop = ticks.length;
    timer.stop();
    vi.advanceTimersByTime(1000);
    expect(ticks.length).toBe(countBeforeStop);
  });
});

describe('MediaFallbackManager & PipController', () => {
  it('starts and stops silent AudioContext fallback cleanly', async () => {
    const startMock = vi.fn();
    const stopMock = vi.fn();
    const closeMock = vi.fn(async () => undefined);
    const connectMock = vi.fn();

    class MockAudioContext {
      state = 'running';
      sampleRate = 48000;
      destination = {};
      createBuffer = vi.fn(() => ({}));
      createBufferSource = vi.fn(() => ({
        buffer: null,
        loop: false,
        connect: connectMock,
        start: startMock,
        stop: stopMock,
        disconnect: vi.fn(),
      }));
      createGain = vi.fn(() => ({
        gain: { value: 1 },
        connect: connectMock,
      }));
      close = closeMock;
      resume = vi.fn(async () => undefined);
    }

    vi.stubGlobal('AudioContext', MockAudioContext);
    const media = new MediaFallbackManager();
    await media.start();

    expect(media.getSnapshot().mediaAudioActive).toBe(true);
    expect(media.getSnapshot().mediaFallbackActive).toBe(true);
    expect(startMock).toHaveBeenCalledTimes(1);

    media.stop();
    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(closeMock).toHaveBeenCalledTimes(1);
    expect(media.getSnapshot().mediaFallbackActive).toBe(false);
    vi.unstubAllGlobals();
  });

  it('opens, updates, and closes Document Picture-in-Picture window', async () => {
    const onStop = vi.fn();
    const onState = vi.fn();
    const closeWin = vi.fn();
    const pipDoc = document.implementation.createHTMLDocument('PiP');

    const mockPipWin = {
      document: pipDoc,
      addEventListener: vi.fn(),
      close: closeWin,
    };

    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
        requestWindow: vi.fn(async () => mockPipWin),
      },
    });

    const pip = new PipController(onState, onStop);
    const opened = await pip.open(null, 'Awake: 00:05');

    expect(opened).toBe(true);
    expect(pip.getState().pipActive).toBe(true);
    expect(pipDoc.getElementById('mj-pip-status')?.textContent).toBe('Awake: 00:05');

    pip.updateStatus('Awake: 00:10');
    expect(pipDoc.getElementById('mj-pip-status')?.textContent).toBe('Awake: 00:10');

    const stopBtn = pipDoc.querySelector('button');
    stopBtn?.click();
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(closeWin).toHaveBeenCalled();

    Reflect.deleteProperty(window, 'documentPictureInPicture');
  });
});
