/**
 * Formats milliseconds into HH:MM:SS or MM:SS for live timers.
 */
export function formatClock(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Formats an interval in milliseconds into a human-readable short label.
 */
export function formatIntervalLabel(ms: number): string {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = sec / 60;
  if (Number.isInteger(min)) {
    if (min >= 60 && min % 60 === 0) return `${min / 60}h`;
    return `${min}m`;
  }
  return `${Math.floor(min)}m ${sec % 60}s`;
}

/**
 * Computes the next delay with optional +/-15% natural jitter, bounded to >= 1000ms.
 */
export function computeNextDelayMs(
  baseMs: number,
  jitterEnabled: boolean,
  randomFn: () => number = Math.random,
): number {
  const safeBase = Math.max(1000, Math.round(baseMs));
  if (!jitterEnabled) return safeBase;
  const factor = 0.85 + randomFn() * 0.3; // [0.85, 1.15]
  return Math.max(1000, Math.round(safeBase * factor));
}

export const INTERVAL_PRESETS_MS: ReadonlyArray<{ label: string; ms: number }> = [
  { label: '10s', ms: 10_000 },
  { label: '30s', ms: 30_000 },
  { label: '1m', ms: 60_000 },
  { label: '3m', ms: 180_000 },
  { label: '5m', ms: 300_000 },
  { label: '10m', ms: 600_000 },
  { label: '15m', ms: 900_000 },
  { label: '30m', ms: 1_800_000 },
];

export const DURATION_PRESETS_MS: ReadonlyArray<{ label: string; ms: number | null }> = [
  { label: 'Unlimited', ms: null },
  { label: '30m', ms: 30 * 60_000 },
  { label: '1h', ms: 60 * 60_000 },
  { label: '2h', ms: 2 * 60 * 60_000 },
  { label: '4h', ms: 4 * 60 * 60_000 },
  { label: '8h', ms: 8 * 60 * 60_000 },
];
