export interface RandomJumpResult {
  dx: number;
  dy: number;
  targetX: number;
  targetY: number;
  steps: Array<[number, number]>;
}

export class RandomAxisWalker {
  constructor(options?: {
    maxRadius?: number;
    minStep?: number;
    randomFn?: () => number;
  });
  reset(): void;
  nextJump(): RandomJumpResult;
}
