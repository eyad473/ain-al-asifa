import { MAP } from '../config/worldmap';
import { SpatialHash } from '../core/spatialHash';
import { buildLayout } from './layout';
import { NavGrid } from './nav';
import { PROPS, type Prop } from './props';
import { Terrain } from './terrain';

export interface RayHit { t: number; prop: number }

/** Immutable battlefield: terrain, static props, navigation. Built once and shared by all missions. */
export class World {
  readonly terrain = new Terrain();
  readonly props: Prop[] = buildLayout(this.terrain);
  readonly nav: NavGrid;
  private readonly hash = new SpatialHash(MAP.half, 24, 4096);
  private readonly near = new Int32Array(256);
  private readonly hit: RayHit = { t: -1, prop: -1 };

  constructor() {
    this.props.forEach((p, i) => { if (PROPS[p.kind].solid) this.hash.insert(i, p.x, p.z, Math.hypot(p.hx, p.hz)); });
    this.nav = new NavGrid(this.terrain, this.props);
  }
  ground(x: number, z: number): number { return this.terrain.heightAt(x, z); }
  /** Ids of props near a point, written into the caller's buffer. */
  propsNear(x: number, z: number, r: number, out: Int32Array): number { return this.hash.query(x, z, r, out); }

  /** Nearest static hit along a ray. The returned object is reused. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, terrainStep = 5): RayHit {
    const tt = this.terrain.raycast(ox, oy, oz, dx, dy, dz, max, terrainStep);
    let best = tt < 0 ? max : tt, prop = -1;
    const seg = 20;
    for (let s = 0; s < best; s += seg) {
      const m = Math.min(s + seg / 2, best);
      const n = this.hash.query(ox + dx * m, oz + dz * m, seg / 2, this.near);
      for (let i = 0; i < n; i++) {
        const id = this.near[i]!, t = rayBox(this.props[id]!, ox, oy, oz, dx, dy, dz, best);
        if (t >= 0 && t < best) { best = t; prop = id; }
      }
    }
    this.hit.t = prop >= 0 || tt >= 0 ? best : -1;
    this.hit.prop = prop;
    return this.hit;
  }
  clearLine(ax: number, ay: number, az: number, bx: number, by: number, bz: number, terrainStep = 7): boolean {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
    if (d < 0.5) return true;
    return this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.4, terrainStep).t < 0;
  }
  /** Pushes a sphere out of static props. Writes the correction normal into `n` and returns the depth, 0 when free. */
  pushOut(p: { x: number; y: number; z: number }, r: number, n: { x: number; y: number; z: number }): number {
    const count = this.hash.query(p.x, p.z, r + 1, this.near);
    let depth = 0;
    for (let i = 0; i < count; i++) {
      const b = this.props[this.near[i]!]!;
      const dx = p.x - b.x, dz = p.z - b.z;
      const lx = dx * b.cos - dz * b.sin, lz = dx * b.sin + dz * b.cos, ly = p.y - (b.y + b.hy);
      const ox = b.hx + r - Math.abs(lx), oy = b.hy + r - Math.abs(ly), oz = b.hz + r - Math.abs(lz);
      if (ox <= 0 || oy <= 0 || oz <= 0) continue;
      let nx = 0, ny = 0, nz = 0, d: number;
      if (ox < oy && ox < oz) { d = ox; nx = Math.sign(lx) || 1; }
      else if (oz < oy) { d = oz; nz = Math.sign(lz) || 1; }
      else { d = oy; ny = ly >= 0 || p.y - oy < this.ground(p.x, p.z) ? 1 : -1; if (ny > 0) d = b.hy + r - ly; }
      const wx = nx * b.cos + nz * b.sin, wz = -nx * b.sin + nz * b.cos;
      p.x += wx * d; p.y += ny * d; p.z += wz * d;
      n.x = wx; n.y = ny; n.z = wz;
      depth = Math.max(depth, d);
    }
    return depth;
  }
}

/** Slab test of a ray against a yawed box standing on its base. */
export function rayBox(b: Prop, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number {
  const rx = ox - b.x, rz = oz - b.z;
  return slab(rx * b.cos - rz * b.sin, oy - b.y - b.hy, rx * b.sin + rz * b.cos, dx * b.cos - dz * b.sin, dy, dx * b.sin + dz * b.cos, b.hx, b.hy, b.hz, max);
}
/** Entry distance of a ray into an origin-centred box, 0 if it starts inside, or -1. */
export function slab(px: number, py: number, pz: number, dx: number, dy: number, dz: number, hx: number, hy: number, hz: number, max: number): number {
  let t0 = 0, t1 = max;
  for (let a = 0; a < 3; a++) {
    const p = a === 0 ? px : a === 1 ? py : pz, d = a === 0 ? dx : a === 1 ? dy : dz, h = a === 0 ? hx : a === 1 ? hy : hz;
    if (Math.abs(d) < 1e-9) { if (p < -h || p > h) return -1; continue; }
    let n = (-h - p) / d, f = (h - p) / d;
    if (n > f) { const s = n; n = f; f = s; }
    if (n > t0) t0 = n;
    if (f < t1) t1 = f;
    if (t0 > t1) return -1;
  }
  return t0;
}
