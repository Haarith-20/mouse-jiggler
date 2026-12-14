import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// X11 KeySym constants (keysymdef.h)
const X11_KEYSYMS = {
  Shift: 0xffe1, // XK_Shift_L
  F15: 0xffcc, // XK_F15
  ScrollLock: 0xff14, // XK_Scroll_Lock
};

/**
 * Linux native driver:
 * 1) X11 in-process via koffi (libX11.so.6 + libXtst.so.6)
 * 2) Automatic CLI fallback to xdotool (X11) or ydotool (Wayland)
 * 3) systemd-inhibit keep-awake assertion when available
 */
export function createLinuxDriver({
  koffiLoader = () => require('koffi'),
  execSyncFn = execFileSync,
  spawnFn = spawn,
  env = process.env,
} = {}) {
  let x11 = null;
  let xtst = null;
  let display = null;
  let XOpenDisplay = null;
  let XCloseDisplay = null;
  let XFlush = null;
  let XKeysymToKeycode = null;
  let XTestFakeRelativeMotionEvent = null;
  let XTestFakeKeyEvent = null;
  let x11Ready = false;
  let cliTool = null; // 'xdotool' | 'ydotool'
  let inhibitProc = null;
  let initialized = false;

  function init() {
    if (initialized) {
      return {
        ok: x11Ready || Boolean(cliTool),
        error: x11Ready || cliTool ? null : 'Neither libXtst nor xdotool/ydotool is available.',
      };
    }
    initialized = true;

    try {
      const koffi = koffiLoader();
      x11 = koffi.load('libX11.so.6');
      xtst = koffi.load('libXtst.so.6');

      XOpenDisplay = x11.func('void* XOpenDisplay(const char *display_name)');
      XCloseDisplay = x11.func('int XCloseDisplay(void *display)');
      XFlush = x11.func('int XFlush(void *display)');
      XKeysymToKeycode = x11.func('uint32 XKeysymToKeycode(void *display, ulong keysym)');
      XTestFakeRelativeMotionEvent = xtst.func(
        'int XTestFakeRelativeMotionEvent(void *display, int x, int y, ulong delay)',
      );
      XTestFakeKeyEvent = xtst.func(
        'int XTestFakeKeyEvent(void *display, uint32 keycode, bool is_press, ulong delay)',
      );

      display = XOpenDisplay(null);
      if (display) {
        x11Ready = true;
        return { ok: true, error: null };
      }
    } catch {
      x11Ready = false;
    }

    // Fallback detection for Wayland (ydotool) or X11 CLI (xdotool)
    const isWayland = Boolean(env.WAYLAND_DISPLAY);
    const candidates = isWayland ? ['ydotool', 'xdotool'] : ['xdotool', 'ydotool'];
    for (const cmd of candidates) {
      try {
        execSyncFn('which', [cmd], { stdio: 'ignore' });
        cliTool = cmd;
        return { ok: true, error: null };
      } catch {
        // Try next tool.
      }
    }

    return {
      ok: false,
      error: 'Install libxtst6 + libx11-6, xdotool (X11), or ydotool (Wayland) for Linux OS cursor control.',
    };
  }

  function moveMouse(dx, dy) {
    const status = init();
    if (!status.ok) return { ok: false, method: 'none', error: status.error };

    if (x11Ready && display) {
      XTestFakeRelativeMotionEvent(display, Math.round(dx), Math.round(dy), 0);
      XFlush(display);
      return { ok: true, method: 'linux-XTest' };
    }

    try {
      if (cliTool === 'xdotool') {
        execSyncFn('xdotool', ['mousemove_relative', '--', String(Math.round(dx)), String(Math.round(dy))]);
        return { ok: true, method: 'linux-xdotool' };
      }
      if (cliTool === 'ydotool') {
        execSyncFn('ydotool', ['mousemove', '--', String(Math.round(dx)), String(Math.round(dy))]);
        return { ok: true, method: 'linux-ydotool' };
      }
    } catch (err) {
      return {
        ok: false,
        method: `linux-${cliTool}`,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    return { ok: false, method: 'none', error: status.error };
  }

  function pressKey(safeKey = 'F15') {
    const status = init();
    if (!status.ok) return { ok: false, method: 'none', error: status.error };

    if (x11Ready && display) {
      const sym = X11_KEYSYMS[safeKey] ?? X11_KEYSYMS.F15;
      const keycode = XKeysymToKeycode(display, sym);
      if (!keycode) {
        return { ok: false, method: 'linux-XTest-Key', error: `No keycode for ${safeKey}` };
      }
      XTestFakeKeyEvent(display, keycode, true, 0);
      XTestFakeKeyEvent(display, keycode, false, 0);
      XFlush(display);
      return { ok: true, method: 'linux-XTest-Key' };
    }

    try {
      if (cliTool === 'xdotool') {
        const keyName = safeKey === 'ScrollLock' ? 'Scroll_Lock' : safeKey === 'Shift' ? 'Shift_L' : 'F15';
        execSyncFn('xdotool', ['key', keyName]);
        return { ok: true, method: 'linux-xdotool-Key' };
      }
      if (cliTool === 'ydotool') {
        // Linux input-event-codes: KEY_LEFTSHIFT = 42, KEY_SCROLLLOCK = 70, KEY_F15 = 185
        const code = safeKey === 'Shift' ? 42 : safeKey === 'ScrollLock' ? 70 : 185;
        execSyncFn('ydotool', ['key', `${code}:1`, `${code}:0`]);
        return { ok: true, method: 'linux-ydotool-Key' };
      }
    } catch (err) {
      return {
        ok: false,
        method: `linux-${cliTool}-Key`,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    return { ok: false, method: 'none', error: status.error };
  }

  function setAwake(enabled) {
    if (enabled) {
      if (inhibitProc) return { ok: true, method: 'linux-systemd-inhibit' };
      try {
        inhibitProc = spawnFn(
          'systemd-inhibit',
          ['--what=idle:sleep', '--who=MouseJiggler', '--why=Keep device awake', 'sleep', 'infinity'],
          { stdio: 'ignore' },
        );
        inhibitProc.on('error', () => {
          inhibitProc = null;
        });
        return { ok: true, method: 'linux-systemd-inhibit' };
      } catch {
        return { ok: false, method: 'linux-systemd-inhibit' };
      }
    } else {
      if (inhibitProc) {
        try {
          inhibitProc.kill();
        } catch {
          // Ignore kill errors.
        }
        inhibitProc = null;
      }
      return { ok: true, method: 'linux-systemd-inhibit' };
    }
  }

  function dispose() {
    setAwake(false);
    if (display && XCloseDisplay) {
      try {
        XCloseDisplay(display);
      } catch {
        // Ignore close errors.
      }
      display = null;
      x11Ready = false;
    }
  }

  return {
    name: 'Linux X11 / Wayland (XTest / xdotool / ydotool)',
    platform: 'linux',
    init,
    moveMouse,
    pressKey,
    setAwake,
    dispose,
  };
}
