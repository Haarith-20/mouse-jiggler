import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const VK_MAP = {
  Shift: 0x10,
  F15: 0x7e,
  ScrollLock: 0x91,
};

const INPUT_MOUSE = 0;
const INPUT_KEYBOARD = 1;
const MOUSEEVENTF_MOVE = 0x0001;
const KEYEVENTF_KEYUP = 0x0002;
const ES_CONTINUOUS = 0x80000000;
const ES_SYSTEM_REQUIRED = 0x00000001;
const ES_DISPLAY_REQUIRED = 0x00000002;

/**
 * Windows native driver using koffi FFI -> user32.dll & kernel32.dll.
 * Zero C++ compilation required (uses koffi prebuilt binaries).
 */
export function createWindowsDriver(koffiLoader = () => require('koffi')) {
  let user32 = null;
  let kernel32 = null;
  let inputSize = 0;
  let GetCursorPos = null;
  let SetCursorPos = null;
  let SendInput = null;
  let SetThreadExecutionState = null;
  let initialized = false;
  let initError = null;

  function init() {
    if (initialized) return { ok: !initError, error: initError };
    initialized = true;
    try {
      const koffi = koffiLoader();
      user32 = koffi.load('user32.dll');
      kernel32 = koffi.load('kernel32.dll');

      const POINT = koffi.struct('MJ_WIN_POINT', { x: 'long', y: 'long' });
      const MOUSEINPUT = koffi.struct('MJ_WIN_MOUSEINPUT', {
        dx: 'long',
        dy: 'long',
        mouseData: 'uint32',
        dwFlags: 'uint32',
        time: 'uint32',
        dwExtraInfo: 'uintptr_t',
      });
      const KEYBDINPUT = koffi.struct('MJ_WIN_KEYBDINPUT', {
        wVk: 'uint16',
        wScan: 'uint16',
        dwFlags: 'uint32',
        time: 'uint32',
        dwExtraInfo: 'uintptr_t',
      });
      const HARDWAREINPUT = koffi.struct('MJ_WIN_HARDWAREINPUT', {
        uMsg: 'uint32',
        wParamL: 'uint16',
        wParamH: 'uint16',
      });
      const INPUT_UNION = koffi.union('MJ_WIN_INPUT_UNION', {
        mi: MOUSEINPUT,
        ki: KEYBDINPUT,
        hi: HARDWAREINPUT,
      });
      const INPUT = koffi.struct('MJ_WIN_INPUT', {
        type: 'uint32',
        u: INPUT_UNION,
      });

      inputSize = koffi.sizeof(INPUT);
      GetCursorPos = user32.func('bool __stdcall GetCursorPos(_Out_ MJ_WIN_POINT *lpPoint)');
      SetCursorPos = user32.func('bool __stdcall SetCursorPos(int X, int Y)');
      SendInput = user32.func('uint32 __stdcall SendInput(uint32 cInputs, MJ_WIN_INPUT *pInputs, int cbSize)');
      SetThreadExecutionState = kernel32.func('uint32 __stdcall SetThreadExecutionState(uint32 esFlags)');

      return { ok: true, error: null };
    } catch (err) {
      initError = err instanceof Error ? err.message : String(err);
      return { ok: false, error: initError };
    }
  }

  function moveMouse(dx, dy) {
    const status = init();
    if (!status.ok) return { ok: false, method: 'none', error: status.error };

    const sent = SendInput(
      1,
      [
        {
          type: INPUT_MOUSE,
          u: {
            mi: {
              dx,
              dy,
              mouseData: 0,
              dwFlags: MOUSEEVENTF_MOVE,
              time: 0,
              dwExtraInfo: 0,
            },
          },
        },
      ],
      inputSize,
    );

    if (sent > 0) {
      const pt = {};
      const hasPos = GetCursorPos(pt);
      return { ok: true, method: 'win32-SendInput', position: hasPos ? pt : null };
    }

    // Fallback to SetCursorPos if SendInput is blocked (e.g., UIPI on elevated window).
    const pt = {};
    if (GetCursorPos(pt) && SetCursorPos(pt.x + dx, pt.y + dy)) {
      return { ok: true, method: 'win32-SetCursorPos', position: { x: pt.x + dx, y: pt.y + dy } };
    }

    return {
      ok: false,
      method: 'win32-SendInput',
      error: 'Desktop input denied (headless or elevated window focus).',
    };
  }

  function pressKey(safeKey = 'F15') {
    const status = init();
    if (!status.ok) return { ok: false, method: 'none', error: status.error };

    const vk = VK_MAP[safeKey] ?? VK_MAP.F15;
    const sent = SendInput(
      2,
      [
        {
          type: INPUT_KEYBOARD,
          u: { ki: { wVk: vk, wScan: 0, dwFlags: 0, time: 0, dwExtraInfo: 0 } },
        },
        {
          type: INPUT_KEYBOARD,
          u: { ki: { wVk: vk, wScan: 0, dwFlags: KEYEVENTF_KEYUP, time: 0, dwExtraInfo: 0 } },
        },
      ],
      inputSize,
    );

    return {
      ok: sent === 2,
      method: 'win32-SendInput-Key',
      error: sent === 2 ? null : 'Key injection blocked by current desktop session.',
    };
  }

  function setAwake(enabled) {
    const status = init();
    if (!status.ok || !SetThreadExecutionState) return { ok: false };
    const flags = enabled
      ? (ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED) >>> 0
      : ES_CONTINUOUS >>> 0;
    const prev = SetThreadExecutionState(flags);
    return { ok: prev !== 0, method: 'win32-SetThreadExecutionState' };
  }

  function dispose() {
    setAwake(false);
  }

  return {
    name: 'Windows Win32 (SendInput + ExecutionState)',
    platform: 'win32',
    init,
    moveMouse,
    pressKey,
    setAwake,
    dispose,
  };
}
