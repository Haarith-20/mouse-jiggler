import { describe, expect, it } from 'vitest';
import { buildNativeHelperScript } from '../utils/nativeScripts';
import { computeNextDelayMs, formatClock, formatIntervalLabel } from '../utils/timeFormat';

describe('timeFormat utilities', () => {
  it('formats milliseconds into MM:SS and HH:MM:SS cleanly', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(-5000)).toBe('00:00');
    expect(formatClock(65_000)).toBe('01:05');
    expect(formatClock(3_661_000)).toBe('01:01:01');
  });

  it('formats interval labels across seconds, minutes, and hours', () => {
    expect(formatIntervalLabel(10_000)).toBe('10s');
    expect(formatIntervalLabel(60_000)).toBe('1m');
    expect(formatIntervalLabel(300_000)).toBe('5m');
    expect(formatIntervalLabel(3_600_000)).toBe('1h');
    expect(formatIntervalLabel(90_000)).toBe('1m 30s');
  });

  it('computes deterministic or jittered delays bounded to >= 1000ms', () => {
    expect(computeNextDelayMs(300_000, false)).toBe(300_000);
    expect(computeNextDelayMs(200, false)).toBe(1000);

    // min random = 0 => 0.85x, max random = 1 => 1.15x
    expect(computeNextDelayMs(10_000, true, () => 0)).toBe(8500);
    expect(computeNextDelayMs(10_000, true, () => 1)).toBe(11500);
  });
});

describe('nativeScripts generator', () => {
  it('generates Windows PowerShell script matching mode, interval, and duration', () => {
    const script = buildNativeHelperScript('windows', 'both', 300_000, 3_600_000, 'F15');
    expect(script).toContain('SetThreadExecutionState');
    expect(script).toContain('Cursor]::Position');
    expect(script).toContain('{F15}');
    expect(script).toContain('Start-Sleep -Seconds 300');
    expect(script).toContain('AddSeconds(3600)');
  });

  it('generates macOS caffeinate and Linux xdotool scripts', () => {
    const mac = buildNativeHelperScript('macos', 'mouse', 60_000, 7_200_000, 'Shift');
    expect(mac).toContain('caffeinate -dimsu -t 7200');

    const linux = buildNativeHelperScript('linux', 'keyboard', 30_000, null, 'ScrollLock');
    expect(linux).toContain('xdotool');
    expect(linux).toContain('Scroll_Lock');
    expect(linux).not.toContain('mousemove_relative');
  });
});
