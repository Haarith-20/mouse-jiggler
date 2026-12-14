/**
 * Bounded random axis-point walker that selects non-repeating (x, y) destinations
 * inside a safe box around the starting cursor position and splits jumps into
 * small natural increments so the cursor never drifts off-screen.
 */
export class RandomAxisWalker {
  constructor({ maxRadius = 60, minStep = 4, randomFn = Math.random } = {}) {
    this.maxRadius = Math.max(10, maxRadius);
    this.minStep = Math.max(1, minStep);
    this.randomFn = randomFn;
    this.posX = 0;
    this.posY = 0;
  }

  reset() {
    this.posX = 0;
    this.posY = 0;
  }

  /**
   * Generates a random destination (targetX, targetY) within [-maxRadius, +maxRadius]
   * and returns the delta (dx, dy) from the current tracked offset plus sub-steps.
   */
  nextJump() {
    let targetX = 0;
    let targetY = 0;
    let dx = 0;
    let dy = 0;

    for (let attempt = 0; attempt < 8; attempt += 1) {
      targetX = Math.round((this.randomFn() * 2 - 1) * this.maxRadius);
      targetY = Math.round((this.randomFn() * 2 - 1) * this.maxRadius);
      dx = targetX - this.posX;
      dy = targetY - this.posY;
      if (Math.hypot(dx, dy) >= this.minStep) {
        break;
      }
    }

    if (Math.hypot(dx, dy) < this.minStep) {
      dx = this.posX >= 0 ? -this.minStep : this.minStep;
      dy = this.posY >= 0 ? -Math.ceil(this.minStep / 2) : Math.ceil(this.minStep / 2);
      targetX = this.posX + dx;
      targetY = this.posY + dy;
    }

    this.posX = targetX;
    this.posY = targetY;

    const segments = Math.max(2, Math.min(4, Math.floor(this.randomFn() * 3) + 2));
    const steps = [];
    let remX = dx;
    let remY = dy;

    for (let i = 0; i < segments - 1; i += 1) {
      const ratio = (0.2 + this.randomFn() * 0.35) / (segments - i - 0.3);
      const sx = Math.round(remX * Math.min(0.85, ratio));
      const sy = Math.round(remY * Math.min(0.85, ratio));
      remX -= sx;
      remY -= sy;
      if (sx !== 0 || sy !== 0) {
        steps.push([sx, sy]);
      }
    }
    if (remX !== 0 || remY !== 0 || steps.length === 0) {
      steps.push([remX, remY]);
    }

    return {
      dx,
      dy,
      targetX,
      targetY,
      steps,
    };
  }
}
