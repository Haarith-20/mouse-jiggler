import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createOsDriver } from './drivers/index.mjs';
import { RandomAxisWalker } from './randomMotion.mjs';

export const DEFAULT_BRIDGE_PORT = 47891;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
};

const MICRO_STEPS = [
  [3, 1],
  [-3, -1],
  [2, -2],
  [-2, 2],
];

function computeDelayMs(baseMs, jitterEnabled, randomFn = Math.random) {
  const safeBase = Math.max(1000, Math.round(baseMs || 300_000));
  if (!jitterEnabled) return safeBase;
  const factor = 0.85 + randomFn() * 0.3;
  return Math.max(1000, Math.round(safeBase * factor));
}

export class OsJigglerEngine {
  constructor(driver = createOsDriver()) {
    this.driver = driver;
    this.status = 'idle'; // 'idle' | 'running' | 'completed'
    this.config = {
      inputMode: 'both',
      movementPattern: 'random',
      intervalMs: 300_000,
      durationLimitMs: null,
      jitterEnabled: true,
      safeKey: 'F15',
    };
    this.startedAt = null;
    this.nextPulseAt = null;
    this.pulseCount = 0;
    this.lastPulse = null;
    this.lastError = null;
    this.stepIndex = 0;
    this.walker = new RandomAxisWalker();
    this.ticker = null;
  }

  getInfo() {
    const driverInit = this.driver.init();
    return {
      driverName: this.driver.name,
      platform: this.driver.platform,
      arch: process.arch,
      driverReady: driverInit.ok,
      driverError: driverInit.error ?? null,
    };
  }

  getState() {
    const now = Date.now();
    const elapsedMs = this.status === 'running' && this.startedAt ? Math.max(0, now - this.startedAt) : 0;
    const remainingMs =
      this.status === 'running' && this.config.durationLimitMs !== null && this.startedAt
        ? Math.max(0, this.config.durationLimitMs - elapsedMs)
        : this.status === 'completed'
          ? 0
          : null;
    const nextPulseInMs =
      this.status === 'running' && this.nextPulseAt ? Math.max(0, this.nextPulseAt - now) : null;

    return {
      status: this.status,
      config: { ...this.config },
      stats: {
        status: this.status,
        startedAt: this.startedAt,
        elapsedMs,
        remainingMs,
        nextPulseInMs,
        pulseCount: this.pulseCount,
        lastPulse: this.lastPulse,
      },
      lastError: this.lastError,
      driver: this.getInfo(),
    };
  }

  triggerPulse() {
    let dx = 0;
    let dy = 0;
    let steps = [];
    if (this.config.movementPattern === 'micro') {
      [dx, dy] = MICRO_STEPS[this.stepIndex % MICRO_STEPS.length];
      this.stepIndex = (this.stepIndex + 1) % MICRO_STEPS.length;
      steps = [[dx, dy]];
    } else {
      const jump = this.walker.nextJump();
      dx = jump.dx;
      dy = jump.dy;
      steps = jump.steps;
    }

    const mode = this.config.inputMode;
    const shouldMouse = mode === 'mouse' || mode === 'both';
    const shouldKey = mode === 'keyboard' || mode === 'both';

    let mouseRes = null;
    let keyRes = null;
    const errors = [];

    if (shouldMouse) {
      for (const [sx, sy] of steps) {
        mouseRes = this.driver.moveMouse(sx, sy);
        if (!mouseRes.ok && mouseRes.error) {
          errors.push(mouseRes.error);
          break;
        }
      }
    }
    if (shouldKey) {
      keyRes = this.driver.pressKey(this.config.safeKey);
      if (!keyRes.ok && keyRes.error) errors.push(keyRes.error);
    }

    this.pulseCount += 1;
    this.lastError = errors.length > 0 ? errors.join(' | ') : null;
    this.lastPulse = {
      id: this.pulseCount,
      kind: mode,
      timestamp: Date.now(),
      dx: shouldMouse ? dx : 0,
      dy: shouldMouse ? dy : 0,
      key: shouldKey ? this.config.safeKey : undefined,
      osMethod: [mouseRes?.method, keyRes?.method].filter(Boolean).join(' + '),
    };

    return this.lastPulse;
  }

  start(partialConfig = {}) {
    this.updateConfig(partialConfig);
    this.stopTimer();

    const now = Date.now();
    this.status = 'running';
    this.startedAt = now;
    this.pulseCount = 0;
    this.lastPulse = null;
    this.lastError = null;
    this.stepIndex = 0;
    this.walker.reset();

    this.driver.setAwake(true);
    this.triggerPulse();

    const delay = computeDelayMs(this.config.intervalMs, this.config.jitterEnabled);
    this.nextPulseAt = now + delay;

    this.ticker = setInterval(() => {
      this.tick(Date.now());
    }, 500);
    if (typeof this.ticker.unref === 'function') {
      // Keep running when used as server, only unref not needed if headless owns event loop.
    }

    return this.getState();
  }

  tick(now = Date.now()) {
    if (this.status !== 'running' || !this.startedAt) return;

    const elapsed = now - this.startedAt;
    if (this.config.durationLimitMs !== null && elapsed >= this.config.durationLimitMs) {
      this.stop(true);
      return;
    }

    if (this.nextPulseAt !== null && now >= this.nextPulseAt) {
      this.triggerPulse();
      this.nextPulseAt = now + computeDelayMs(this.config.intervalMs, this.config.jitterEnabled);
    }
  }

  updateConfig(partialConfig = {}) {
    const next = { ...this.config };
    if (partialConfig.inputMode === 'mouse' || partialConfig.inputMode === 'keyboard' || partialConfig.inputMode === 'both') {
      next.inputMode = partialConfig.inputMode;
    }
    if (partialConfig.movementPattern === 'random' || partialConfig.movementPattern === 'micro') {
      next.movementPattern = partialConfig.movementPattern;
    }
    if (typeof partialConfig.intervalMs === 'number' && Number.isFinite(partialConfig.intervalMs)) {
      next.intervalMs = Math.max(1000, Math.round(partialConfig.intervalMs));
    }
    if (partialConfig.durationLimitMs === null) {
      next.durationLimitMs = null;
    } else if (typeof partialConfig.durationLimitMs === 'number' && Number.isFinite(partialConfig.durationLimitMs)) {
      next.durationLimitMs = Math.max(1000, Math.round(partialConfig.durationLimitMs));
    }
    if (typeof partialConfig.jitterEnabled === 'boolean') {
      next.jitterEnabled = partialConfig.jitterEnabled;
    }
    if (partialConfig.safeKey === 'F15' || partialConfig.safeKey === 'Shift' || partialConfig.safeKey === 'ScrollLock') {
      next.safeKey = partialConfig.safeKey;
    }

    const intervalChanged = next.intervalMs !== this.config.intervalMs || next.jitterEnabled !== this.config.jitterEnabled;
    this.config = next;

    if (this.status === 'running' && intervalChanged) {
      this.nextPulseAt = Date.now() + computeDelayMs(this.config.intervalMs, this.config.jitterEnabled);
    }
    return this.getState();
  }

  stop(completed = false) {
    this.stopTimer();
    this.driver.setAwake(false);
    this.status = completed ? 'completed' : 'idle';
    this.startedAt = null;
    this.nextPulseAt = null;
    return this.getState();
  }

  stopTimer() {
    if (this.ticker) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }

  dispose() {
    this.stop(false);
    this.driver.dispose();
  }
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 64 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, distDir, reqPath) {
  if (!distDir || !fs.existsSync(distDir)) {
    sendJson(res, 404, { ok: false, error: 'Static bundle not built yet. Run npm run build.' });
    return;
  }

  const normalized = path.normalize(reqPath.split('?')[0]).replace(/^(\.\.[/\\])+/, '');
  const rel = normalized === '/' || normalized === '\\' ? 'index.html' : normalized.replace(/^[/\\]+/, '');
  let filePath = path.resolve(distDir, rel);

  if (!filePath.startsWith(path.resolve(distDir))) {
    sendJson(res, 403, { ok: false, error: 'Forbidden' });
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
}

/**
 * Creates the local loopback HTTP bridge (+ optional static SPA server).
 */
export function createOsBridgeServer({
  engine = new OsJigglerEngine(),
  distDir = path.resolve(process.cwd(), 'dist'),
} = {}) {
  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const urlPath = (req.url || '/').split('?')[0];

    if (method === 'OPTIONS') {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      if (method === 'GET' && urlPath === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          ...engine.getInfo(),
          status: engine.status,
        });
        return;
      }

      if (method === 'GET' && urlPath === '/api/status') {
        sendJson(res, 200, { ok: true, ...engine.getState() });
        return;
      }

      if (method === 'POST' && urlPath === '/api/start') {
        const body = await readJsonBody(req);
        const state = engine.start(body);
        sendJson(res, 200, { ok: true, ...state });
        return;
      }

      if (method === 'POST' && urlPath === '/api/stop') {
        const state = engine.stop(false);
        sendJson(res, 200, { ok: true, ...state });
        return;
      }

      if (method === 'POST' && urlPath === '/api/config') {
        const body = await readJsonBody(req);
        const state = engine.updateConfig(body);
        sendJson(res, 200, { ok: true, ...state });
        return;
      }

      if (method === 'POST' && urlPath === '/api/pulse') {
        const pulse = engine.triggerPulse();
        sendJson(res, 200, { ok: true, pulse, ...engine.getState() });
        return;
      }

      if (method === 'GET') {
        serveStatic(res, distDir, urlPath);
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Not found' });
    } catch (err) {
      sendJson(res, 400, {
        ok: false,
        error: err instanceof Error ? err.message : 'Request failed',
      });
    }
  });

  return { server, engine };
}
