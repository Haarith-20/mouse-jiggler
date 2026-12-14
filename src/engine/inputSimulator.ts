import type { InputMode, PulseEvent, SafeKeyOption } from '../types/jiggler';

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

  public reset(): void {
    this.pulseCounter = 0;
    this.stepIndex = 0;
    this.scrollToggle = false;
  }

  public triggerPulse(
    mode: InputMode,
    safeKey: SafeKeyOption,
    stageTarget?: HTMLElement | null,
    scrollSentinel?: HTMLElement | null,
  ): PulseEvent {
    this.pulseCounter += 1;
    this.stepIndex = (this.stepIndex + 1) % 4;

    // Alternating 1-3px diamond micro-pattern returns cursor back to origin cleanly.
    const offsets: ReadonlyArray<[number, number]> = [
      [3, 1],
      [-3, 2],
      [-2, -3],
      [2, 0],
    ];
    const [dx, dy] = offsets[this.stepIndex];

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
