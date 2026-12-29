import { Rng } from './rng';

/** Seeded 2D gradient noise with fbm and ridged variants. */
export class Noise2D {
  private readonly perm = new Uint8Array(512);
  private readonly gx = new Float32Array(256);
  private readonly gy = new Float32Array(256);
  constructor(seed: number) {
    const rng = new Rng(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      p[i] = i;
      const a = rng.next() * Math.PI * 2;
      this.gx[i] = Math.cos(a);
      this.gy[i] = Math.sin(a);
    }
    for (let i = 255; i > 0; i--) {
      const j = rng.int(0, i);
      const t = p[i]!; p[i] = p[j]!; p[j] = t;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]!;
  }
  private g(ix: number, iy: number, fx: number, fy: number): number {
    const h = this.perm[this.perm[ix & 255]! + (iy & 255)]!;
    return this.gx[h]! * fx + this.gy[h]! * fy;
  }
  /** Roughly -1..1. */
  at(x: number, y: number): number {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = this.g(ix, iy, fx, fy), b = this.g(ix + 1, iy, fx - 1, fy);
    const c = this.g(ix, iy + 1, fx, fy - 1), d = this.g(ix + 1, iy + 1, fx - 1, fy - 1);
    return (a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v) * 1.5;
  }
  fbm(x: number, y: number, octaves: number): number {
    let sum = 0, amp = 0.5;
    for (let i = 0; i < octaves; i++) {
      sum += this.at(x, y) * amp;
      amp *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7;
    }
    return sum;
  }
  ridged(x: number, y: number, octaves: number): number {
    let sum = 0, amp = 0.5;
    for (let i = 0; i < octaves; i++) {
      sum += (1 - Math.abs(this.at(x, y))) * amp;
      amp *= 0.5; x = x * 2.1 + 31.4; y = y * 2.1 + 5.3;
    }
    return sum;
  }
}
