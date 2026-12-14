import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// macOS virtual key codes (Carbon Events.h)
const MAC_KEY_CODES = {
  Shift: 56,
  F15: 113,
  ScrollLock: 107,
};

const KCG_EVENT_MOUSE_MOVED = 5;
const KCG_HID_EVENT_TAP = 0;

/**
 * macOS native driver using koffi FFI -> CoreGraphics.framework + caffeinate power assertion.
 */
export function createMacDriver({
  koffiLoader = () => require('koffi'),
  spawnFn = spawn,
} = {}) {
  let cg = null;
  let CGEventCreate = null;
  let CGEventGetLocation = null;
  let CGEventCreateMouseEvent = null;
  let CGEventCreateKeyboardEvent = null;
  let CGEventPost = null;
  let CFRelease = null;
  let caffeinateProc = null;
  let initialized = false;
  let initError = null;

  function init() {
    if (initialized) return { ok: !initError, error: initError };
    initialized = true;
    try {
      const koffi = koffiLoader();
      cg = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics');

      const CGPoint = koffi.struct('MJ_MAC_CGPoint', { x: 'double', y: 'double' });
      CGEventCreate = cg.func('void* CGEventCreate(void *source)');
      CGEventGetLocation = cg.func('MJ_MAC_CGPoint CGEventGetLocation(void *event)');
      CGEventCreateMouseEvent = cg.func(
        'void* CGEventCreateMouseEvent(void *source, uint32 mouseType, MJ_MAC_CGPoint mouseCursorPosition, uint32 mouseButton)',
      );
      CGEventCreateKeyboardEvent = cg.func(
        'void* CGEventCreateKeyboardEvent(void *source, uint16 virtualKey, bool keyDown)',
      );
      CGEventPost = cg.func('void CGEventPost(uint32 tap, void *event)');
      CFRelease = cg.func('void CFRelease(void *cf)');

      return { ok: true, error: null };
    } catch (err) {
      initError = err instanceof Error ? err.message : String(err);
      return { ok: false, error: initError };
    }
  }

  function moveMouse(dx, dy) {
    const status = init();
    if (!status.ok) return { ok: false, method: 'none', error: status.error };

    let baseEvent = null;
    let moveEvent = null;
    try {
      baseEvent = CGEventCreate(null);
      if (!baseEvent) {
        return {
          ok: false,
          method: 'macos-CoreGraphics',
          error: 'CGEventCreate returned null (grant Accessibility permission if needed).',
        };
      }
      const loc = CGEventGetLocation(baseEvent);
      const target = { x: loc.x + dx, y: loc.y + dy };
      moveEvent = CGEventCreateMouseEvent(null, KCG_EVENT_MOUSE_MOVED, target, 0);
      if (!moveEvent) {
        return { ok: false, method: 'macos-CoreGraphics', error: 'CGEventCreateMouseEvent failed.' };
      }
      CGEventPost(KCG_HID_EVENT_TAP, moveEvent);
      return { ok: true, method: 'macos-CoreGraphics', position: target };
    } catch (err) {
      return {
        ok: false,
        method: 'macos-CoreGraphics',
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      if (moveEvent && CFRelease) CFRelease(moveEvent);
      if (baseEvent && CFRelease) CFRelease(baseEvent);
    }
  }

  function pressKey(safeKey = 'F15') {
    const status = init();
    if (!status.ok) return { ok: false, method: 'none', error: status.error };

    const vk = MAC_KEY_CODES[safeKey] ?? MAC_KEY_CODES.F15;
    let downEv = null;
    let upEv = null;
    try {
      downEv = CGEventCreateKeyboardEvent(null, vk, true);
      upEv = CGEventCreateKeyboardEvent(null, vk, false);
      if (downEv) CGEventPost(KCG_HID_EVENT_TAP, downEv);
      if (upEv) CGEventPost(KCG_HID_EVENT_TAP, upEv);
      return { ok: Boolean(downEv && upEv), method: 'macos-CoreGraphics-Key' };
    } catch (err) {
      return {
        ok: false,
        method: 'macos-CoreGraphics-Key',
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      if (downEv && CFRelease) CFRelease(downEv);
      if (upEv && CFRelease) CFRelease(upEv);
    }
  }

  function setAwake(enabled) {
    if (enabled) {
      if (caffeinateProc) return { ok: true, method: 'macos-caffeinate' };
      try {
        caffeinateProc = spawnFn('caffeinate', ['-dimsu'], { stdio: 'ignore' });
        caffeinateProc.on('error', () => {
          caffeinateProc = null;
        });
        return { ok: true, method: 'macos-caffeinate' };
      } catch {
        return { ok: false, method: 'macos-caffeinate' };
      }
    } else {
      if (caffeinateProc) {
        try {
          caffeinateProc.kill();
        } catch {
          // Ignore kill errors.
        }
        caffeinateProc = null;
      }
      return { ok: true, method: 'macos-caffeinate' };
    }
  }

  function dispose() {
    setAwake(false);
  }

  return {
    name: 'macOS CoreGraphics + caffeinate',
    platform: 'darwin',
    init,
    moveMouse,
    pressKey,
    setAwake,
    dispose,
  };
}
