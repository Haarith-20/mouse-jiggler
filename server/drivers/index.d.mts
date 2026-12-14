export interface DriverActionResult {
  ok: boolean;
  method?: string;
  error?: string | null;
  position?: { x: number; y: number } | null;
}

export interface OsDriver {
  name: string;
  platform: string;
  init(): { ok: boolean; error?: string | null };
  moveMouse(dx: number, dy: number): DriverActionResult;
  pressKey(safeKey?: string): DriverActionResult;
  setAwake(enabled: boolean): DriverActionResult;
  dispose(): void;
}

export function createOsDriver(
  platform?: string,
  overrides?: {
    koffiLoader?: () => unknown;
    spawnFn?: (...args: unknown[]) => unknown;
    execSyncFn?: (...args: unknown[]) => unknown;
    env?: Record<string, string | undefined>;
  },
): OsDriver;
