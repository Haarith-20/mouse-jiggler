import type { InputMode, MovementPattern, PulseEvent, SafeKeyOption } from '../types/jiggler';

const SAFE_KEY_CODES: Record<SafeKeyOption, { code: string; keyCode: number }> = {
  Shift: { code: 'ShiftLeft', keyCode: 16 },
  F15: { code: 'F15', keyCode: 126 },
  ScrollLock: { code: 'ScrollLock', keyCode: 145 },
};

/**
 * Dispatches lightweight in-browser synthetic mouse, keyboard, and micro-scroll pulses
 * for web session activity without interfering with user typing or page layout.
 */
export class InputSimulator {
  private pulseCounter = 0;
  private stepIndex = 0;
  private scrollToggle = false;
  private posX = 0;
  private posY = 0;

  public reset(): void {
    this.pulseCounter = 0;
    this.stepIndex = 0;
    this.scrollToggle = false;
    this.posX = 0;
    this.posY = 0;
  }

  public triggerPulse(
    mode: InputMode,
    safeKey: SafeKeyOption,
    stageTarget?: HTMLElement | null,
    scrollSentinel?: HTMLElement | null,
    movementPattern: MovementPattern = 'random',
  ): PulseEvent {
    this.pulseCounter += 1;

    let dx = 0;
    let dy = 0;
    if (movementPattern === 'micro') {
      this.stepIndex = (this.stepIndex + 1) % 4;
      const offsets: ReadonlyArray<[number, number]> = [
        [3, 1],
        [-3, 2],
        [-2, -3],
        [2, 0],
      ];
      [dx, dy] = offsets[this.stepIndex];
    } else {
      const targetX = Math.round((Math.random() * 2 - 1) * 16);
      const targetY = Math.round((Math.random() * 2 - 1) * 16);
      dx = targetX - this.posX;
      dy = targetY - this.posY;
      if (dx === 0 && dy === 0) {
        dx = this.posX >= 0 ? -4 : 4;
        dy = this.posY >= 0 ? -2 : 2;
      }
      this.posX += dx;
      this.posY += dy;
    }

    const shouldMouse = mode === 'mouse' || mode === 'both';
    const shouldKeyboard = mode === 'keyboard' || mode === 'both';

    if (shouldMouse) {
      this.dispatchMousePulse(dx, dy, stageTarget, scrollSentinel);
    }
    if (shouldKeyboard) {
      this.dispatchKeyboardPulse(safeKey);
    }

    return {
      id: this.pulseCounter,
      kind: mode,
      timestamp: Date.now(),
      dx: shouldMouse ? dx : 0,
      dy: shouldMouse ? dy : 0,
      key: shouldKeyboard ? safeKey : undefined,
    };
  }

  private dispatchMousePulse(
    dx: number,
    dy: number,
    stageTarget?: HTMLElement | null,
    scrollSentinel?: HTMLElement | null,
  ): void {
    if (typeof document === 'undefined') return;
    const target = stageTarget ?? document.body ?? document.documentElement;
    if (!target) return;

    const rect =
      typeof target.getBoundingClientRect === 'function'
        ? target.getBoundingClientRect()
        : { left: 100, top: 100, width: 100, height: 100 };

    const clientX = Math.round(rect.left + rect.width / 2 + dx);
    const clientY = Math.round(rect.top + rect.height / 2 + dy);

    if (typeof PointerEvent !== 'undefined') {
      target.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
          pointerType: 'mouse',
          isPrimary: true,
        }),
      );
    }

    target.dispatchEvent(
      new MouseEvent('mousemove', {
        bubbles: true,
        cancelable: true,
        clientX,
        clientY,
        movementX: dx,
        movementY: dy,
      }),
    );

    if (scrollSentinel) {
      this.scrollToggle = !this.scrollToggle;
      scrollSentinel.scrollTop = this.scrollToggle ? 1 : 0;
    }
  }

  private dispatchKeyboardPulse(safeKey: SafeKeyOption): void {
    if (typeof document === 'undefined') return;
    const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
    if (!target) return;

    const meta = SAFE_KEY_CODES[safeKey];
    const init: KeyboardEventInit = {
      key: safeKey,
      code: meta.code,
      keyCode: meta.keyCode,
      which: meta.keyCode,
      bubbles: true,
      cancelable: true,
      shiftKey: safeKey === 'Shift',
    };

    target.dispatchEvent(new KeyboardEvent('keydown', init));
    target.dispatchEvent(new KeyboardEvent('keyup', init));
  }
}
