import type http from 'node:http';
import type { OsDriver } from './drivers/index.mjs';

export const DEFAULT_BRIDGE_PORT: number;

export class OsJigglerEngine {
  status: 'idle' | 'running' | 'completed';
  constructor(driver?: OsDriver);
  getInfo(): {
    driverName: string;
    platform: string;
    arch: string;
    driverReady: boolean;
    driverError: string | null;
  };
  getState(): {
    status: 'idle' | 'running' | 'completed';
    config: Record<string, unknown>;
    stats: {
      status: string;
      startedAt: number | null;
      elapsedMs: number;
      remainingMs: number | null;
      nextPulseInMs: number | null;
      pulseCount: number;
      lastPulse: Record<string, unknown> | null;
    };
    lastError: string | null;
    driver: Record<string, unknown>;
  };
  triggerPulse(): Record<string, unknown>;
  start(partialConfig?: Record<string, unknown>): Record<string, unknown>;
  tick(now?: number): void;
  updateConfig(partialConfig?: Record<string, unknown>): Record<string, unknown>;
  stop(completed?: boolean): Record<string, unknown>;
  dispose(): void;
}

export function createOsBridgeServer(options?: {
  engine?: OsJigglerEngine;
  distDir?: string;
}): {
  server: http.Server;
  engine: OsJigglerEngine;
};
