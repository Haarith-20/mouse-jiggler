import type { JigglerConfig, OsBridgeState, PulseEvent } from '../types/jiggler';

export const DEFAULT_OS_BRIDGE_URL = 'http://127.0.0.1:47891';

interface HealthResponse {
  ok: boolean;
  driverName: string;
  platform: string;
  driverReady: boolean;
  driverError: string | null;
  status: 'idle' | 'running' | 'completed';
}

interface StatusResponse {
  ok: boolean;
  status: 'idle' | 'running' | 'completed';
  stats: {
    pulseCount: number;
    lastPulse: (PulseEvent & { osMethod?: string }) | null;
  };
  lastError: string | null;
  driver: {
    driverName: string;
    platform: string;
    driverReady: boolean;
    driverError: string | null;
  };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 1200,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export class OsBridgeClient {
  private baseUrl: string;

  constructor(baseUrl = DEFAULT_OS_BRIDGE_URL) {
    this.baseUrl = baseUrl;
  }

  public async checkHealth(): Promise<OsBridgeState> {
    try {
      const data = await fetchJsonWithTimeout<HealthResponse>(`${this.baseUrl}/api/health`);
      return {
        connected: Boolean(data.ok),
        driverName: data.driverName ?? null,
        platform: data.platform ?? null,
        driverReady: Boolean(data.driverReady),
        driverError: data.driverError ?? null,
        lastError: null,
        lastMethod: null,
      };
    } catch {
      return {
        connected: false,
        driverName: null,
        platform: null,
        driverReady: false,
        driverError: null,
        lastError: null,
        lastMethod: null,
      };
    }
  }

  public async start(config: JigglerConfig): Promise<StatusResponse | null> {
    try {
      return await fetchJsonWithTimeout<StatusResponse>(`${this.baseUrl}/api/start`, {
        method: 'POST',
        body: JSON.stringify({
          inputMode: config.inputMode,
          movementPattern: config.movementPattern,
          intervalMs: config.intervalMs,
          durationLimitMs: config.durationLimitMs,
          jitterEnabled: config.jitterEnabled,
          safeKey: config.safeKey,
        }),
      });
    } catch {
      return null;
    }
  }

  public async stop(): Promise<StatusResponse | null> {
    try {
      return await fetchJsonWithTimeout<StatusResponse>(`${this.baseUrl}/api/stop`, {
        method: 'POST',
      });
    } catch {
      return null;
    }
  }

  public async updateConfig(patch: Partial<JigglerConfig>): Promise<StatusResponse | null> {
    try {
      return await fetchJsonWithTimeout<StatusResponse>(`${this.baseUrl}/api/config`, {
        method: 'POST',
        body: JSON.stringify(patch),
      });
    } catch {
      return null;
    }
  }

  public async pulse(): Promise<StatusResponse | null> {
    try {
      return await fetchJsonWithTimeout<StatusResponse>(`${this.baseUrl}/api/pulse`, {
        method: 'POST',
      });
    } catch {
      return null;
    }
  }

  public async getStatus(): Promise<StatusResponse | null> {
    try {
      return await fetchJsonWithTimeout<StatusResponse>(`${this.baseUrl}/api/status`);
    } catch {
      return null;
    }
  }
}
