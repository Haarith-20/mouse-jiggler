import { describe, expect, it, vi } from 'vitest';
import { createOsDriver } from '../../server/drivers/index.mjs';
import { OsJigglerEngine, createOsBridgeServer } from '../../server/osAgent.mjs';
import { RandomAxisWalker } from '../../server/randomMotion.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFn = (...args: any[]) => any;

function makeMockKoffi(overrides: Record<string, AnyFn> = {}) {
  const fnMap: Record<string, AnyFn> = {
    GetCursorPos: (pt: { x: number; y: number }) => {
      pt.x = 500;
      pt.y = 400;
      return true;
    },
    SetCursorPos: () => true,
    SendInput: (count: number) => count,
    SetThreadExecutionState: () => 0x80000000,
    CGEventCreate: () => ({ ptr: 1 }),
    CGEventGetLocation: () => ({ x: 300, y: 200 }),
    CGEventCreateMouseEvent: () => ({ ptr: 2 }),
    CGEventCreateKeyboardEvent: () => ({ ptr: 3 }),
    CGEventPost: () => undefined,
    CFRelease: () => undefined,
    XOpenDisplay: () => ({ ptr: 4 }),
    XCloseDisplay: () => 0,
    XFlush: () => 0,
    XKeysymToKeycode: () => 50,
    XTestFakeRelativeMotionEvent: () => 1,
    XTestFakeKeyEvent: () => 1,
    ...overrides,
  };

  return () => ({
    load: () => ({
      func: (sig: string) => {
        const match = sig.match(/([A-Za-z0-9_]+)\(/);
        const name = match ? match[1] : 'unknown';
        return (...args: unknown[]) => fnMap[name]?.(...args);
      },
    }),
    struct: () => ({}),
    union: () => ({}),
    sizeof: () => 40,
  });
}

describe('Cross-OS Native Drivers', () => {
  it('Windows driver moves real cursor via SendInput, sends keys, and toggles ExecutionState', () => {
    const sendInputSpy = vi.fn((count: number) => count);
    const execStateSpy = vi.fn(() => 0x80000000);
    const driver = createOsDriver('win32', {
      koffiLoader: makeMockKoffi({
        SendInput: sendInputSpy,
        SetThreadExecutionState: execStateSpy,
      }),
    });

    const moveRes = driver.moveMouse(3, 1);
    expect(moveRes.ok).toBe(true);
    expect(moveRes.method).toBe('win32-SendInput');
    expect(sendInputSpy).toHaveBeenCalledTimes(1);

    const keyRes = driver.pressKey('F15');
    expect(keyRes.ok).toBe(true);
    expect(sendInputSpy).toHaveBeenCalledTimes(2);

    const awakeOn = driver.setAwake(true);
    expect(awakeOn.ok).toBe(true);
    expect(execStateSpy).toHaveBeenCalledWith(0x80000003);

    driver.dispose();
    expect(execStateSpy).toHaveBeenLastCalledWith(0x80000000);
  });

  it('macOS driver moves cursor via CoreGraphics and manages caffeinate process', () => {
    const postSpy = vi.fn();
    const killSpy = vi.fn();
    const spawnSpy = vi.fn(() => ({
      on: vi.fn(),
      kill: killSpy,
    }));

    const driver = createOsDriver('darwin', {
      koffiLoader: makeMockKoffi({ CGEventPost: postSpy }),
      spawnFn: spawnSpy,
    });

    const moveRes = driver.moveMouse(4, -2);
    expect(moveRes.ok).toBe(true);
    expect(moveRes.method).toBe('macos-CoreGraphics');
    expect(moveRes.position).toEqual({ x: 304, y: 198 });
    expect(postSpy).toHaveBeenCalledTimes(1);

    const keyRes = driver.pressKey('Shift');
    expect(keyRes.ok).toBe(true);
    expect(postSpy).toHaveBeenCalledTimes(3); // key down + key up

    driver.setAwake(true);
    expect(spawnSpy).toHaveBeenCalledWith('caffeinate', ['-dimsu'], { stdio: 'ignore' });

    driver.dispose();
    expect(killSpy).toHaveBeenCalledTimes(1);
  });

  it('Linux driver moves cursor via XTest and falls back to xdotool/ydotool when X11 lib is absent', () => {
    const xtestMoveSpy = vi.fn(() => 1);
    const xtestKeySpy = vi.fn(() => 1);
    const killSpy = vi.fn();

    const x11Driver = createOsDriver('linux', {
      koffiLoader: makeMockKoffi({
        XTestFakeRelativeMotionEvent: xtestMoveSpy,
        XTestFakeKeyEvent: xtestKeySpy,
      }),
      spawnFn: vi.fn(() => ({ on: vi.fn(), kill: killSpy })),
    });

    expect(x11Driver.moveMouse(3, 1).method).toBe('linux-XTest');
    expect(xtestMoveSpy).toHaveBeenCalled();
    expect(x11Driver.pressKey('F15').method).toBe('linux-XTest-Key');
    expect(xtestKeySpy).toHaveBeenCalledTimes(2);
    x11Driver.setAwake(true);
    x11Driver.dispose();
    expect(killSpy).toHaveBeenCalled();

    // Wayland fallback via ydotool when koffi libX11 fails
    const execMock = vi.fn();
    const waylandDriver = createOsDriver('linux', {
      koffiLoader: () => {
        throw new Error('libX11 not found');
      },
      execSyncFn: execMock,
      env: { WAYLAND_DISPLAY: 'wayland-0' },
    });

    expect(waylandDriver.moveMouse(2, 0).method).toBe('linux-ydotool');
    expect(execMock).toHaveBeenCalledWith('ydotool', ['mousemove', '--', '2', '0']);
    waylandDriver.dispose();
  });
});

describe('OsJigglerEngine & Local HTTP Bridge', () => {
  it('starts, moves OS cursor on schedule, auto-completes on duration limit, and exposes PNA CORS API', async () => {
    const mockDriver = createOsDriver('win32', { koffiLoader: makeMockKoffi() });
    const engine = new OsJigglerEngine(mockDriver);
    const { server } = createOsBridgeServer({ engine, distDir: '' });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const base = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${base}/api/health`);
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get('access-control-allow-private-network')).toBe('true');
      const health = await healthRes.json();
      expect(health.ok).toBe(true);
      expect(health.driverReady).toBe(true);

      const startRes = await fetch(`${base}/api/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputMode: 'both',
          intervalMs: 10_000,
          durationLimitMs: 60_000,
          jitterEnabled: false,
          safeKey: 'F15',
        }),
      });
      const started = await startRes.json();
      expect(started.status).toBe('running');
      expect(started.stats.pulseCount).toBe(1);
      expect(started.stats.lastPulse.osMethod).toContain('win32-SendInput');

      const pulseRes = await fetch(`${base}/api/pulse`, { method: 'POST' });
      const pulsed = await pulseRes.json();
      expect(pulsed.stats.pulseCount).toBe(2);

      // Simulate duration expiry via engine.tick
      engine.tick((started.stats.startedAt as number) + 61_000);
      expect(engine.getState().status).toBe('completed');

      const stopRes = await fetch(`${base}/api/stop`, { method: 'POST' });
      const stopped = await stopRes.json();
      expect(stopped.status).toBe('idle');
    } finally {
      engine.dispose();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('RandomAxisWalker & Multi-Step OS Jumps', () => {
  it('generates bounded non-zero random axis destinations whose sub-steps sum exactly to (dx, dy)', () => {
    const walker = new RandomAxisWalker({ maxRadius: 50, minStep: 4 });
    let prevTarget = '';
    let seenDistinct = 0;

    for (let i = 0; i < 20; i += 1) {
      const jump = walker.nextJump();
      expect(Math.abs(jump.targetX)).toBeLessThanOrEqual(50);
      expect(Math.abs(jump.targetY)).toBeLessThanOrEqual(50);
      expect(Math.hypot(jump.dx, jump.dy)).toBeGreaterThanOrEqual(4);
      expect(jump.steps.length).toBeGreaterThanOrEqual(1);

      const sumX = jump.steps.reduce((acc, [sx]) => acc + sx, 0);
      const sumY = jump.steps.reduce((acc, [, sy]) => acc + sy, 0);
      expect(sumX).toBe(jump.dx);
      expect(sumY).toBe(jump.dy);

      const key = `${jump.targetX},${jump.targetY}`;
      if (key !== prevTarget) seenDistinct += 1;
      prevTarget = key;
    }

    expect(seenDistinct).toBeGreaterThanOrEqual(15);
  });

  it('dispatches multiple OS moveMouse sub-steps per pulse in random movementPattern', () => {
    const sendInputSpy = vi.fn((count: number) => count);
    const driver = createOsDriver('win32', {
      koffiLoader: makeMockKoffi({ SendInput: sendInputSpy }),
    });
    const engine = new OsJigglerEngine(driver);

    engine.updateConfig({ inputMode: 'mouse', movementPattern: 'random' });
    const pulse = engine.triggerPulse();

    expect(pulse.kind).toBe('mouse');
    expect(Math.hypot(pulse.dx as number, pulse.dy as number)).toBeGreaterThanOrEqual(4);
    expect(sendInputSpy.mock.calls.length).toBeGreaterThanOrEqual(1);

    engine.dispose();
  });
});
