export type InputMode = 'mouse' | 'keyboard' | 'both';

export type MovementPattern = 'random' | 'micro';

export type KeepAwakeStrategy = 'auto' | 'wakelock' | 'media' | 'hybrid';

export type SafeKeyOption = 'Shift' | 'F15' | 'ScrollLock';

export type JigglerStatus = 'idle' | 'running' | 'completed';

export interface JigglerConfig {
  inputMode: InputMode;
  movementPattern: MovementPattern;
  intervalMs: number;
  durationLimitMs: number | null; // null = unlimited
  jitterEnabled: boolean;
  safeKey: SafeKeyOption;
  keepAwakeStrategy: KeepAwakeStrategy;
  antiFreezeLockEnabled: boolean;
}

export interface EngineDiagnostics {
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  wakeLockError: string | null;
  mediaFallbackActive: boolean;
  mediaVideoActive: boolean;
  mediaAudioActive: boolean;
  webLockActive: boolean;
  workerTimerActive: boolean;
  pipSupported: boolean;
  pipActive: boolean;
  documentPipSupported: boolean;
  visibilityState: DocumentVisibilityState;
}

export interface PulseEvent {
  id: number;
  kind: 'mouse' | 'keyboard' | 'both';
  timestamp: number;
  dx: number;
  dy: number;
  key?: SafeKeyOption;
  osMethod?: string;
}

export interface OsBridgeState {
  connected: boolean;
  driverName: string | null;
  platform: string | null;
  driverReady: boolean;
  driverError: string | null;
  lastError: string | null;
  lastMethod: string | null;
}

export interface JigglerStats {
  status: JigglerStatus;
  startedAt: number | null;
  elapsedMs: number;
  remainingMs: number | null;
  nextPulseInMs: number | null;
  pulseCount: number;
  lastPulse: PulseEvent | null;
}
