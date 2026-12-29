import { clamp, lerp, smoothstep } from '../core/math';
import { Noise2D } from '../core/noise';
import { BASE, MAP, MESAS, ROADS, ROAD_WIDTH, SITES, WADI, WADI_DEPTH, WADI_WIDTH } from '../config/worldmap';

const distToSegment = (x: number, z: number, a: readonly [number, number], b: readonly [number, number]): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
  const ex = x - a[0] - dx * t, ez = z - a[1] - dz * t; return Math.sqrt(ex * ex + ez * ez);
};
export const distToPath = (x: number, z: number, path: readonly (readonly [number, number])[]): number => {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, distToSegment(x, z, path[i - 1]!, path[i]!));
  return best;
};
/** Resamples a polyline with Catmull-Rom smoothing, about `step` metres apart. */
export const smoothPath = (path: readonly (readonly [number, number])[], step: number): [number, number][] => {
  const out: [number, number][] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const p0 = path[Math.max(0, i - 1)]!, p1 = path[i]!, p2 = path[i + 1]!, p3 = path[Math.min(path.length - 1, i + 2)]!;
    const n = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const last = path[path.length - 1]!;
  out.push([last[0], last[1]]);
  return out;
};

/** Heightfield on a 3m grid plus masks used by both navigation and shading. */
export class Terrain {
  readonly n = MAP.size / MAP.cell + 1;
  readonly height = new Float32Array(this.n * this.n);
  readonly road = new Float32Array(this.n * this.n);
  readonly pad = new Float32Array(this.n * this.n);
  readonly rock = new Float32Array(this.n * this.n);
  readonly roads: Record<keyof typeof ROADS, [number, number][]>;
  private readonly noise = new Noise2D(MAP.seed);

  constructor() {
    this.roads = {} as Record<keyof typeof ROADS, [number, number][]>;
    for (const k of Object.keys(ROADS) as (keyof typeof ROADS)[]) this.roads[k] = smoothPath(ROADS[k], 6);
    this.shape();
    this.flattenSites();
    this.carveRoads();
  }

  private shape(): void {
    const { n } = this;
    const ns = this.noise;
    const wadi = smoothPath(WADI, 30);
    // The river bed only matters nearby. Distance changes by at most one cell per cell, so far stretches are skipped.
    const reach = WADI_WIDTH * 1.35 + 14; let clearUntil = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (i === 0) clearUntil = 0;
      const x = i * MAP.cell - MAP.half, z = j * MAP.cell - MAP.half, k = j * n + i;
      let h = 20 + ns.fbm(x / 430, z / 430, 3) * 30;
      // Wind-shaped dunes: warped ridges with a gentle windward side and a steep lee side.
      const duneMask = smoothstep(-0.28, 0.3, ns.at(x / 380 + 9, z / 380 - 4) + 0.12);
      const warp = ns.fbm(x / 170, z / 170, 2) * 2.3;
      const ph = ((x * 0.55 + z * 0.84) / 74 + warp) % 1;
      const t = ph < 0 ? ph + 1 : ph;
      const dune = t < 0.72 ? smoothstep(0, 0.72, t) : 1 - smoothstep(0.72, 1, t);
      h += dune * duneMask * (5 + 5 * (ns.at(x / 130, z / 130) + 0.6)) + ns.fbm(x / 46, z / 46, 3) * 2.1;
      let rock = 0;
      for (const [mx, mz, r, mh] of MESAS) {
        const ax = x - mx, az = z - mz;
        if (ax * ax + az * az > r * r * 3.61) continue;
        const d = Math.sqrt(ax * ax + az * az);
        const wob = d + ns.fbm(x / 38, z / 38, 3) * r * 0.55;
        const wall = 1 - smoothstep(r * 0.78, r * 0.98, wob);
        const skirt = 1 - smoothstep(r * 0.8, r * 1.6, wob);
        const step = Math.max(0, 1 - smoothstep(r * 0.42, r * 0.5, wob)) * 0.28;
        h += (wall * 0.72 + step + skirt * skirt * 0.24) * mh * (0.93 + ns.at(x / 21, z / 21) * 0.07);
        rock = Math.max(rock, smoothstep(0.05, 0.5, skirt));
      }
      if (i >= clearUntil) {
        const raw = distToPath(x, z, wadi);
        if (raw > reach) clearUntil = i + Math.floor((raw - reach) / MAP.cell) + 1;
        else {
          const cut = 1 - smoothstep(WADI_WIDTH * 0.5, WADI_WIDTH * 1.35, raw + ns.fbm(x / 55, z / 55, 3) * 13);
          h -= cut * WADI_DEPTH;
          rock = Math.max(rock, smoothstep(0.1, 0.9, cut * (1 - cut) * 4) * 0.8);
        }
      }
      const edge = Math.max(Math.abs(x), Math.abs(z));
      if (edge > 610) {
        const rim = smoothstep(655, 768, edge + ns.fbm(x / 120, z / 120, 3) * 40);
        h += rim * (46 + ns.ridged(x / 150, z / 150, 4) * 62);
        rock = Math.max(rock, rim * 0.9);
      }
      this.height[k] = h;
      this.rock[k] = rock;
    }
  }

  private blendDisc(cx: number, cz: number, inner: number, outer: number, target: number, weight: (x: number, z: number) => number): void {
    const c = MAP.cell, h = MAP.half;
    const i0 = Math.max(0, Math.floor((cx - outer + h) / c)), i1 = Math.min(this.n - 1, Math.ceil((cx + outer + h) / c));
    const j0 = Math.max(0, Math.floor((cz - outer + h) / c)), j1 = Math.min(this.n - 1, Math.ceil((cz + outer + h) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * this.n + i, w = weight(i * c - h, j * c - h);
      this.height[k] = lerp(this.height[k]!, target, w);
      this.pad[k] = Math.max(this.pad[k]!, smoothstep(0.7, 1, w));
      this.rock[k] = this.rock[k]! * (1 - w);
    }
    void inner;
  }

  private flattenSites(): void {
    const bh = this.heightAt(BASE.x, BASE.z) + 2;
    this.blendDisc(BASE.x, BASE.z, 0, 260, bh, (x, z) => {
      const dx = Math.max(0, Math.abs(x - BASE.x) - BASE.hx - 14), dz = Math.max(0, Math.abs(z - BASE.z) - BASE.hz - 14);
      return 1 - smoothstep(0, 60, Math.hypot(dx, dz));
    });
    for (const [id, s] of Object.entries(SITES)) {
      if (id === 'base') continue;
      let sum = 0;
      for (let a = 0; a < 12; a++) sum += this.heightAt(s.x + Math.cos(a * 0.5236) * s.r * 0.6, s.z + Math.sin(a * 0.5236) * s.r * 0.6);
      this.blendDisc(s.x, s.z, s.r, s.r + 38, sum / 12, (x, z) => 1 - smoothstep(s.r * 0.75, s.r + 36, Math.hypot(x - s.x, z - s.z)));
    }
  }

  private carveRoads(): void {
    const weight = new Float32Array(this.height.length), target = new Float32Array(this.height.length);
    const inner = ROAD_WIDTH, outer = ROAD_WIDTH + 17;
    for (const path of Object.values(this.roads)) {
      let prof = path.map(([x, z]) => this.heightAt(x, z));
      for (let pass = 0; pass < 26; pass++) {
        prof = prof.map((v, i) => (i === 0 || i === prof.length - 1 ? v : (prof[i - 1]! + v * 2 + prof[i + 1]!) / 4));
      }
      path.forEach(([px, pz], pi) => {
        const i0 = Math.max(0, Math.floor((px - outer + MAP.half) / MAP.cell)), i1 = Math.min(this.n - 1, Math.ceil((px + outer + MAP.half) / MAP.cell));
        const j0 = Math.max(0, Math.floor((pz - outer + MAP.half) / MAP.cell)), j1 = Math.min(this.n - 1, Math.ceil((pz + outer + MAP.half) / MAP.cell));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const d = Math.hypot(i * MAP.cell - MAP.half - px, j * MAP.cell - MAP.half - pz);
          const w = 1 - smoothstep(inner, outer, d), k = j * this.n + i;
          if (w > weight[k]!) { weight[k] = w; target[k] = prof[pi]!; }
          this.road[k] = Math.max(this.road[k]!, 1 - smoothstep(ROAD_WIDTH - 1.5, ROAD_WIDTH + 2.5, d));
        }
      });
    }
    for (let k = 0; k < weight.length; k++) {
      this.height[k] = lerp(this.height[k]!, target[k]!, weight[k]!);
      this.rock[k] = this.rock[k]! * (1 - weight[k]! * 0.8);
    }
  }

  /** Height on the same triangulation the renderer draws, so wheels never float. */
  heightAt(x: number, z: number): number {
    const m = this.n - 1.0001;
    const fx = clamp((x + MAP.half) / MAP.cell, 0, m), fz = clamp((z + MAP.half) / MAP.cell, 0, m);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * this.n + i;
    const a = this.height[k]!, b = this.height[k + 1]!, c = this.height[k + this.n]!, d = this.height[k + this.n + 1]!;
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  sample(grid: Float32Array, x: number, z: number): number {
    const i = clamp(Math.round((x + MAP.half) / MAP.cell), 0, this.n - 1), j = clamp(Math.round((z + MAP.half) / MAP.cell), 0, this.n - 1);
    return grid[j * this.n + i]!;
  }
  /** Rise over run, measured across `e` metres. */
  slopeAt(x: number, z: number, e = 3): number {
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z), dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return Math.hypot(dx, dz) / (2 * e);
  }
  /** Distance along a ray to the ground, or -1. Direction must be unit length. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, step = 5): number {
    let prev = 0;
    for (let t = step; ; t += step) {
      const d = Math.min(t, max);
      if (oy + dy * d < this.heightAt(ox + dx * d, oz + dz * d)) {
        let lo = prev, hi = d;
        for (let i = 0; i < 7; i++) {
          const mid = (lo + hi) / 2;
          if (oy + dy * mid < this.heightAt(ox + dx * mid, oz + dz * mid)) hi = mid; else lo = mid;
        }
        return hi;
      }
      if (d >= max) return -1;
      prev = d;
    }
  }
}
