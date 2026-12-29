import { MAP } from '../config/worldmap';
import { clamp } from '../core/math';
import { PROPS, type Prop } from './props';
import type { Terrain } from './terrain';

const MAX_SLOPE = 0.5;

/** A* over a coarse grid. Buffers are preallocated; `gen` stamps avoid clearing between searches. */
export class NavGrid {
  readonly n = Math.floor(MAP.size / MAP.navCell);
  /** 0 = blocked, otherwise movement cost. */
  readonly cost = new Float32Array(this.n * this.n);
  private readonly g = new Float32Array(this.n * this.n);
  private readonly from = new Int32Array(this.n * this.n);
  private readonly stamp = new Uint32Array(this.n * this.n);
  private readonly closed = new Uint32Array(this.n * this.n);
  private readonly heap = new Int32Array(this.n * this.n);
  private readonly key = new Float32Array(this.n * this.n);
  private size = 0;
  private gen = 0;

  constructor(terrain: Terrain, props: readonly Prop[]) {
    const c = MAP.navCell;
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) {
      const x = this.pos(i), z = this.pos(j), s = terrain.slopeAt(x, z, 4);
      const edge = Math.max(Math.abs(x), Math.abs(z)) > 725;
      const road = terrain.sample(terrain.road, x, z);
      if ((s > MAX_SLOPE || edge) && road < 0.5) continue;
      this.cost[j * this.n + i] = 1 + s * 5 + (road > 0.3 ? 0 : 0.6);
    }
    for (const p of props) {
      if (!PROPS[p.kind].solid || p.kind === 'pole') continue;
      const m = 2.4, r = Math.hypot(p.hx, p.hz) + m;
      for (let j = this.idx(p.z - r); j <= this.idx(p.z + r); j++) for (let i = this.idx(p.x - r); i <= this.idx(p.x + r); i++) {
        const dx = this.pos(i) - p.x, dz = this.pos(j) - p.z;
        const lx = Math.abs(dx * p.cos - dz * p.sin), lz = Math.abs(dx * p.sin + dz * p.cos);
        if (lx < p.hx + m && lz < p.hz + m) this.cost[j * this.n + i] = 0;
      }
    }
    void c;
  }
  pos(i: number): number { return (i + 0.5) * MAP.navCell - MAP.half; }
  idx(v: number): number { return clamp(Math.floor((v + MAP.half) / MAP.navCell), 0, this.n - 1); }
  walkable(x: number, z: number): boolean { return this.cost[this.idx(z) * this.n + this.idx(x)]! > 0; }

  /** Nearest open cell centre index to a point, searching outward. */
  private nearest(x: number, z: number): number {
    const ci = this.idx(x), cj = this.idx(z);
    for (let r = 0; r < 14; r++) {
      let best = -1, bd = Infinity;
      for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= this.n || j >= this.n) continue;
        const k = j * this.n + i;
        if (this.cost[k]! <= 0) continue;
        const d = Math.hypot(this.pos(i) - x, this.pos(j) - z);
        if (d < bd) { bd = d; best = k; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  /** Moves a point onto the nearest open cell. */
  snap(p: { x: number; z: number }): void {
    if (this.walkable(p.x, p.z)) return;
    const k = this.nearest(p.x, p.z);
    if (k >= 0) { p.x = this.pos(k % this.n); p.z = this.pos(Math.floor(k / this.n)); }
  }

  private push(k: number, f: number): void {
    let i = this.size++;
    this.key[k] = f;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.key[this.heap[p]!]! <= f) break;
      this.heap[i] = this.heap[p]!; i = p;
    }
    this.heap[i] = k;
  }
  private pop(): number {
    const top = this.heap[0]!, last = this.heap[--this.size]!, f = this.key[last]!;
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.key[this.heap[c + 1]!]! < this.key[this.heap[c]!]!) c++;
      if (this.key[this.heap[c]!]! >= f) break;
      this.heap[i] = this.heap[c]!; i = c;
    }
    this.heap[i] = last;
    return top;
  }

  /** Writes smoothed waypoints as x,z pairs into `out` and returns their number, 0 when unreachable. */
  path(ax: number, az: number, bx: number, bz: number, out: Float32Array): number {
    const start = this.nearest(ax, az), goal = this.nearest(bx, bz), n = this.n;
    if (start < 0 || goal < 0) return 0;
    const gen = ++this.gen, gi = goal % n, gj = Math.floor(goal / n);
    this.size = 0;
    this.g[start] = 0; this.stamp[start] = gen; this.from[start] = -1;
    this.push(start, 0);
    let found = false;
    while (this.size > 0 && this.size < this.heap.length - 8) {
      const k = this.pop();
      if (k === goal) { found = true; break; }
      if (this.closed[k] === gen) continue;
      this.closed[k] = gen;
      const ci = k % n, cj = Math.floor(k / n);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const nk = j * n + i, c = this.cost[nk]!;
        if (c <= 0 || this.closed[nk] === gen) continue;
        // No cutting corners around walls.
        if (di && dj && (this.cost[cj * n + i]! <= 0 || this.cost[j * n + ci]! <= 0)) continue;
        const ng = this.g[k]! + c * (di && dj ? 1.414 : 1);
        if (this.stamp[nk] === gen && ng >= this.g[nk]!) continue;
        this.stamp[nk] = gen; this.g[nk] = ng; this.from[nk] = k;
        this.push(nk, ng + Math.hypot(i - gi, j - gj));
      }
    }
    if (!found) return 0;
    return this.extract(goal, bx, bz, out);
  }
  private extract(goal: number, bx: number, bz: number, out: Float32Array): number {
    const chain: number[] = [];
    for (let k = goal; k >= 0; k = this.from[k]!) chain.push(k);
    chain.reverse();
    const max = out.length / 2;
    let count = 0, i = 0;
    while (i < chain.length - 1 && count < max - 1) {
      let j = Math.min(chain.length - 1, i + 9);
      while (j > i + 1 && !this.clear(chain[i]!, chain[j]!)) j--;
      out[count * 2] = this.pos(chain[j]! % this.n);
      out[count * 2 + 1] = this.pos(Math.floor(chain[j]! / this.n));
      count++; i = j;
    }
    if (this.walkable(bx, bz) && count > 0) { out[count * 2 - 2] = bx; out[count * 2 - 1] = bz; }
    return count;
  }
  private clear(a: number, b: number): boolean {
    const ax = a % this.n, az = Math.floor(a / this.n), bx = b % this.n, bz = Math.floor(b / this.n);
    const steps = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 3;
    for (let s = 1; s < steps; s++) {
      const x = ax + ((bx - ax) * s) / steps + 0.5, z = az + ((bz - az) * s) / steps + 0.5;
      const c = this.cost[Math.floor(z) * this.n + Math.floor(x)]!;
      if (c <= 0 || c > 3.2) return false;
    }
    return true;
  }
}
