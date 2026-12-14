#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_BRIDGE_PORT, OsJigglerEngine, createOsBridgeServer } from '../server/osAgent.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

function parseArgs(argv) {
  const opts = {
    headless: false,
    agentOnly: false,
    port: DEFAULT_BRIDGE_PORT,
    mode: 'both',
    pattern: 'random',
    intervalSec: 300,
    durationSec: 0,
    key: 'F15',
    jitter: true,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--headless') opts.headless = true;
    else if (arg === '--agent-only') opts.agentOnly = true;
    else if (arg === '--no-jitter') opts.jitter = false;
    else if (arg === '--port' && argv[i + 1]) opts.port = Number(argv[++i]) || DEFAULT_BRIDGE_PORT;
    else if (arg === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (arg === '--pattern' && argv[i + 1]) opts.pattern = argv[++i];
    else if (arg === '--interval' && argv[i + 1]) opts.intervalSec = Number(argv[++i]) || 300;
    else if (arg === '--duration' && argv[i + 1]) opts.durationSec = Number(argv[++i]) || 0;
    else if (arg === '--key' && argv[i + 1]) opts.key = argv[++i];
  }
  return opts;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

const opts = parseArgs(process.argv.slice(2));

if (opts.headless) {
  const engine = new OsJigglerEngine();
  const info = engine.getInfo();
  console.log(`Mouse Jiggler OS Headless Mode (${info.driverName})`);
  if (!info.driverReady) {
    console.warn(`Driver warning: ${info.driverError}`);
  }
  engine.start({
    inputMode: opts.mode,
    movementPattern: opts.pattern,
    intervalMs: Math.max(1, opts.intervalSec) * 1000,
    durationLimitMs: opts.durationSec > 0 ? opts.durationSec * 1000 : null,
    jitterEnabled: opts.jitter,
    safeKey: opts.key,
  });

  const watcher = setInterval(() => {
    const state = engine.getState();
    if (state.status !== 'running') {
      console.log('Session completed. System sleep lock released.');
      clearInterval(watcher);
      engine.dispose();
      process.exit(0);
    }
  }, 1000);

  const shutdown = () => {
    clearInterval(watcher);
    engine.dispose();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} else {
  const { server, engine } = createOsBridgeServer({ distDir });
  const info = engine.getInfo();

  server.listen(opts.port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${opts.port}`;
    console.log(`Mouse Jiggler OS Cursor Bridge listening on ${url}`);
    console.log(`Platform driver: ${info.driverName} (${info.driverReady ? 'ready' : info.driverError})`);
    if (!opts.agentOnly) {
      openBrowser(url);
    }
  });

  const shutdown = () => {
    engine.dispose();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
