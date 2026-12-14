import { createLinuxDriver } from './linuxDriver.mjs';
import { createMacDriver } from './macDriver.mjs';
import { createWindowsDriver } from './windowsDriver.mjs';

export function createOsDriver(platform = process.platform, overrides = {}) {
  if (platform === 'win32') {
    return createWindowsDriver(overrides.koffiLoader);
  }
  if (platform === 'darwin') {
    return createMacDriver({
      koffiLoader: overrides.koffiLoader,
      spawnFn: overrides.spawnFn,
    });
  }
  if (platform === 'linux') {
    return createLinuxDriver({
      koffiLoader: overrides.koffiLoader,
      execSyncFn: overrides.execSyncFn,
      spawnFn: overrides.spawnFn,
      env: overrides.env,
    });
  }

  return {
    name: `Unsupported (${platform})`,
    platform,
    init: () => ({ ok: false, error: `Unsupported platform: ${platform}` }),
    moveMouse: () => ({ ok: false, method: 'none', error: `Unsupported platform: ${platform}` }),
    pressKey: () => ({ ok: false, method: 'none', error: `Unsupported platform: ${platform}` }),
    setAwake: () => ({ ok: false }),
    dispose: () => undefined,
  };
}
