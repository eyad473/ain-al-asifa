export const STEP = 1 / 60;
const MAX_STEPS = 5;

/** Accumulates real time into fixed 60Hz steps; `alpha` is the interpolation factor for rendering. */
export class FixedStepper {
  private acc = 0;
  alpha = 0;
  constructor(private readonly step: (dt: number) => void) {}
  advance(realDt: number, timeScale = 1): number {
    this.acc += Math.min(realDt, 0.25) * timeScale;
    let n = 0;
    while (this.acc >= STEP && n < MAX_STEPS) {
      this.step(STEP);
      this.acc -= STEP;
      n++;
    }
    // A long stall must not turn into a burst of catch-up steps.
    if (this.acc >= STEP) this.acc = 0;
    this.alpha = this.acc / STEP;
    return n;
  }
  reset(): void { this.acc = 0; this.alpha = 0; }
}
