import type { QualityId } from '../config/quality';

/** What the governor may turn down, in this order: resolution, shadows, particles, plants. */
export interface Dials { scale: number; shadows: boolean; particles: number; plants: number }

/** Watches frame time and trims quality step by step; climbs back only after a long comfortable stretch. */
export class Governor {
  readonly dials: Dials = { scale: 1, shadows: true, particles: 1, plants: 1 };
  private slow = 0; private fast = 0; private avg = 1 / 60; private hold = 2;
  constructor(private readonly minScale: number, private readonly target = 1 / 50) {}
  /** Returns true when a dial moved. */
  frame(dt: number): boolean {
    if (dt <= 0 || dt > 0.25) return false;
    this.avg += (dt - this.avg) * 0.06;
    if (this.hold > 0) { this.hold -= dt; return false; }
    if (this.avg > this.target) { this.slow += dt; this.fast = 0; } else if (this.avg < this.target * 0.86) { this.fast += dt; this.slow = 0; } else this.slow = this.fast = 0;
    if (this.slow > 0.9) { this.slow = 0; this.hold = 0.7; return this.lower(); }
    if (this.fast > 9) { this.fast = 0; this.hold = 1.5; return this.raise(); }
    return false;
  }
  private lower(): boolean {
    const d = this.dials;
    if (d.scale > this.minScale + 0.001) d.scale = Math.max(this.minScale, d.scale - 0.1);
    else if (d.shadows) d.shadows = false;
    else if (d.particles > 0.4) d.particles = Math.max(0.4, d.particles - 0.3);
    else if (d.plants > 0.2) d.plants = Math.max(0.2, d.plants - 0.4);
    else return false;
    return true;
  }
  private raise(): boolean {
    const d = this.dials;
    if (d.plants < 1) d.plants = Math.min(1, d.plants + 0.4); else if (d.particles < 1) d.particles = Math.min(1, d.particles + 0.3); else if (!d.shadows) d.shadows = true; else if (d.scale < 1) d.scale = Math.min(1, d.scale + 0.05); else return false;
    return true;
  }
}
/** First guess from what the browser reveals; the governor corrects it afterwards. */
export function guessQuality(renderer: string, coarse: boolean, memory: number, cores: number): QualityId {
  if (/swiftshader|llvmpipe|software|basic render/i.test(renderer)) return 'low';
  if (coarse) return memory >= 6 && cores >= 8 && /adreno \(tm\) (7[3-9]|8)|apple|mali-g7[1-9]|immortalis/i.test(renderer) ? 'medium' : 'low';
  if (/intel|uhd|iris/i.test(renderer) || cores <= 4) return 'medium';
  return 'high';
}
