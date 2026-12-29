import * as THREE from 'three';

export interface Paint {
  color?: number;
  /** 0..1 camouflage blend. */
  camo?: number;
  /** 0..1 how hot this part runs. */
  heat?: number;
  /** 0..1 lamp glow, or 2 + flutter amount for cloth. */
  glow?: number;
  /** Bevel size; bevel faces are flagged as worn edges. */
  bevel?: number;
}
export interface Place { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number }
type P3 = [number, number, number];
const c = new THREE.Color(), e = new THREE.Euler(), m = new THREE.Matrix4(), v = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);

/** Accumulates painted primitives into one buffer geometry. Attribute aSurf: camo, wear, heat, special. */
export class Geo {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly surf: number[] = [];
  /** `hi` false builds the distant version: details guarded by it are skipped. */
  constructor(readonly hi = true) {}

  private setup(pl: Place): void {
    m.compose(v.set(pl.x ?? 0, pl.y ?? 0, pl.z ?? 0), q.setFromEuler(e.set(pl.rx ?? 0, pl.ry ?? 0, pl.rz ?? 0, 'YXZ')), one);
  }
  private vert(p: P3, nx: number, ny: number, nz: number, pt: Paint, wear: number, special?: number): void {
    v.set(p[0], p[1], p[2]).applyMatrix4(m); n.set(nx, ny, nz).transformDirection(m);
    this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z);
    c.set(pt.color ?? 0x8f7a58);
    this.col.push(c.r, c.g, c.b);
    this.surf.push(pt.camo ?? 0, wear, pt.heat ?? 0, special ?? pt.glow ?? 0);
  }
  private face(a: P3, b: P3, d: P3, f: P3 | null, pt: Paint, wear: number): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    for (const p of f ? [a, b, d, a, d, f] : [a, b, d]) this.vert(p, nx, ny, nz, pt, wear);
  }

  /** Box with chamfered edges. `tx`/`tz` shrink the top for sloped armour. */
  box(w: number, h: number, d: number, pl: Place = {}, pt: Paint = {}, tx = 0, tz = 0): this {
    this.setup(pl);
    const b = this.hi ? Math.min(pt.bevel ?? 0.035, w * 0.3, h * 0.3, d * 0.3) : 0;
    const X = w / 2, Y = h / 2, Z = d / 2;
    const at = (sx: number, sy: number, sz: number, ix: number, iy: number, iz: number): P3 => {
      const top = sy > 0 ? 1 : 0;
      return [sx * (X - top * tx - ix * b), sy * (Y - iy * b), sz * (Z - top * tz - iz * b)];
    };
    const quad = (f: (u: number, w2: number) => P3, flip: boolean, wear: number): void => {
      const a = f(-1, -1), b2 = f(1, -1), c2 = f(1, 1), d2 = f(-1, 1);
      if (flip) this.face(a, d2, c2, b2, pt, wear); else this.face(a, b2, c2, d2, pt, wear);
    };
    for (const s of [-1, 1]) {
      quad((u, w2) => at(s, w2, -u * s, 0, 1, 1), false, 0);
      quad((u, w2) => at(u, s, -w2 * s, 1, 0, 1), false, 0);
      quad((u, w2) => at(u * s, w2, s, 1, 1, 0), false, 0);
    }
    if (b > 0) {
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        const f = s * t > 0;
        // Edges along Y, X and Z, then the eight corner triangles below.
        this.face(at(s, -1, t, 0, 1, 1), f ? at(s, 1, t, 0, 1, 1) : at(s, -1, t, 1, 1, 0), f ? at(s, 1, t, 1, 1, 0) : at(s, 1, t, 1, 1, 0), f ? at(s, -1, t, 1, 1, 0) : at(s, 1, t, 0, 1, 1), pt, 1);
        this.face(at(-1, s, t, 1, 0, 1), f ? at(-1, s, t, 1, 1, 0) : at(1, s, t, 1, 0, 1), f ? at(1, s, t, 1, 1, 0) : at(1, s, t, 1, 1, 0), f ? at(1, s, t, 1, 0, 1) : at(-1, s, t, 1, 1, 0), pt, 1);
        this.face(at(s, t, -1, 1, 0, 1), f ? at(s, t, 1, 1, 0, 1) : at(s, t, -1, 0, 1, 1), f ? at(s, t, 1, 0, 1, 1) : at(s, t, 1, 0, 1, 1), f ? at(s, t, -1, 0, 1, 1) : at(s, t, 1, 1, 0, 1), pt, 1);
      }
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
        const a = at(x, y, z, 0, 1, 1), b2 = at(x, y, z, 1, 0, 1), c2 = at(x, y, z, 1, 1, 0);
        if (x * y * z > 0) this.face(a, b2, c2, null, pt, 1); else this.face(a, c2, b2, null, pt, 1);
      }
    }
    return this;
  }
  /** Extrudes a convex side profile of [z, y] points, in either order, across `w`. */
  prism(outline: readonly (readonly [number, number])[], w: number, pl: Place = {}, pt: Paint = {}, inset = 0): this {
    this.setup(pl);
    const k = outline.length, X = w / 2;
    let area = 0;
    for (let i = 0; i < k; i++) { const p = outline[i]!, o = outline[(i + 1) % k]!; area += p[0] * o[1] - o[0] * p[1]; }
    const profile = area > 0 ? outline : [...outline].reverse();
    let cz = 0, cy = 0;
    for (const p of profile) { cz += p[0] / k; cy += p[1] / k; }
    const b = this.hi ? pt.bevel ?? 0.05 : 0;
    const side = (s: number, i: number, o: number): P3 => {
      const p = profile[i % k]!, dz = cz - p[0], dy = cy - p[1], l = Math.hypot(dz, dy) || 1;
      const f = (o * b + (s !== 0 ? inset : 0)) / l;
      return [s * (X - (o ? 0 : b)), p[1] + dy * f, p[0] + dz * f];
    };
    for (let i = 0; i < k; i++) {
      this.face(side(1, i, 0), side(1, i + 1, 0), side(-1, i + 1, 0), side(-1, i, 0), pt, 0);
      if (b > 0) {
        this.face(side(1, i, 0), side(1, i, 1), side(1, i + 1, 1), side(1, i + 1, 0), pt, 1);
        this.face(side(-1, i, 0), side(-1, i + 1, 0), side(-1, i + 1, 1), side(-1, i, 1), pt, 1);
      }
    }
    for (let i = 1; i < k - 1; i++) {
      this.face(side(1, 0, 1), side(1, i + 1, 1), side(1, i, 1), null, pt, 0);
      this.face(side(-1, 0, 1), side(-1, i, 1), side(-1, i + 1, 1), null, pt, 0);
    }
    return this;
  }
  /** Cylinder or cone along local Y, smooth sided. */
  cyl(r0: number, r1: number, h: number, seg: number, pl: Place = {}, pt: Paint = {}, caps = true): this {
    this.setup(pl);
    const s = this.hi ? seg : Math.max(5, Math.ceil(seg * 0.5)), sl = (r0 - r1) / h, nl = Math.hypot(1, sl);
    for (let i = 0; i < s; i++) {
      const a = (i / s) * Math.PI * 2, b = ((i + 1) / s) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const p: P3[] = [[ca * r0, -h / 2, sa * r0], [ca * r1, h / 2, sa * r1], [cb * r1, h / 2, sb * r1], [cb * r0, -h / 2, sb * r0]];
      const an = [ca, ca, cb, cb], sn = [sa, sa, sb, sb];
      for (const j of [0, 1, 2, 0, 2, 3]) this.vert(p[j]!, an[j]! / nl, sl / nl, sn[j]! / nl, pt, 0);
      if (caps) {
        if (r1 > 0.001) { this.vert([0, h / 2, 0], 0, 1, 0, pt, 0); this.vert(p[2]!, 0, 1, 0, pt, 0.3); this.vert(p[1]!, 0, 1, 0, pt, 0.3); }
        if (r0 > 0.001) { this.vert([0, -h / 2, 0], 0, -1, 0, pt, 0); this.vert(p[0]!, 0, -1, 0, pt, 0.3); this.vert(p[3]!, 0, -1, 0, pt, 0.3); }
      }
    }
    return this;
  }
  /** Cylinder along Z (forward). */
  tube(r0: number, r1: number, l: number, seg: number, pl: Place = {}, pt: Paint = {}): this { return this.cyl(r0, r1, l, seg, { ...pl, rx: (pl.rx ?? 0) - Math.PI / 2 }, pt); }
  /** Cylinder along X (axles, wheels). */
  axle(r: number, l: number, seg: number, pl: Place = {}, pt: Paint = {}, r1 = r): this { return this.cyl(r, r1, l, seg, { ...pl, rz: (pl.rz ?? 0) - Math.PI / 2 }, pt); }
  sphere(r: number, pl: Place = {}, pt: Paint = {}, sy = 1, from = 0, to = Math.PI, su = 14, sv = 9): this {
    this.setup(pl);
    const U = this.hi ? su : 7, V = this.hi ? sv : 4;
    const pnt = (i: number, j: number): [P3, P3] => {
      const a = (i / U) * Math.PI * 2, t = from + (to - from) * (j / V), st = Math.sin(t), ct = Math.cos(t);
      const nx = st * Math.cos(a), nz = st * Math.sin(a), l = Math.hypot(nx, ct / sy, nz);
      return [[nx * r, ct * r * sy, nz * r], [nx / l, ct / sy / l, nz / l]];
    };
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
      const a = pnt(i, j), b = pnt(i + 1, j), d = pnt(i + 1, j + 1), f = pnt(i, j + 1);
      for (const w of [a, b, d, a, d, f]) this.vert(w[0], w[1][0], w[1][1], w[1][2], pt, 0);
    }
    return this;
  }
  /** Track belt around a [z, y] loop. The special channel carries arc length so the shader can scroll links. */
  belt(loop: readonly (readonly [number, number])[], w: number, pl: Place, pt: Paint, thick = 0.12): this {
    this.setup(pl);
    const k = loop.length;
    let s = 0;
    for (let i = 0; i < k; i++) {
      const a = loop[i]!, b = loop[(i + 1) % k]!, dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy), nz = dy / l, ny = -dz / l;
      const ring = (p: readonly [number, number], o: number, x: number): P3 => [x, p[1] + ny * o, p[0] + nz * o];
      for (const [o, sgn] of [[thick, 1], [0, -1]] as const) {
        const q0 = ring(a, o, -w / 2), q1 = ring(a, o, w / 2), q2 = ring(b, o, w / 2), q3 = ring(b, o, -w / 2);
        const list: [P3, number][] = sgn > 0 ? [[q0, s], [q1, s], [q2, s + l], [q0, s], [q2, s + l], [q3, s + l]] : [[q0, s], [q2, s + l], [q1, s], [q0, s], [q3, s + l], [q2, s + l]];
        for (const [p, t] of list) this.vert(p, 0, ny * sgn, nz * sgn, pt, 0, -1 - t);
      }
      for (const sx of [-1, 1]) {
        const q0 = ring(a, 0, (sx * w) / 2), q1 = ring(a, thick, (sx * w) / 2), q2 = ring(b, thick, (sx * w) / 2), q3 = ring(b, 0, (sx * w) / 2);
        const list: [P3, number][] = [[q0, s], [q1, s], [q2, s + l], [q0, s], [q2, s + l], [q3, s + l]];
        if (sx > 0) list.reverse();
        for (const [p, t] of list) this.vert(p, sx, 0, 0, pt, 0, -1 - t);
      }
      s += l;
    }
    return this;
  }
  /** Free-form double-sided sheet, sampled on a grid. */
  sheet(nu: number, nv: number, f: (u: number, v: number) => P3, pl: Place, pt: Paint, flutter: (u: number, v: number) => number = () => 0): this {
    this.setup(pl);
    const U = this.hi ? nu : Math.max(2, nu >> 1), V = this.hi ? nv : Math.max(2, nv >> 1);
    const nrm = (u0: number, w0: number): P3 => {
      // Sampled just inside the sheet, since edges may pinch to a point.
      const u = Math.min(0.97, Math.max(0.03, u0)), w = Math.min(0.97, Math.max(0.03, w0));
      const h = 0.01, a = f(u + h, w), b = f(u - h, w), d = f(u, w + h), g = f(u, w - h);
      const x1 = a[0] - b[0], y1 = a[1] - b[1], z1 = a[2] - b[2], x2 = d[0] - g[0], y2 = d[1] - g[1], z2 = d[2] - g[2];
      const nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2, l = Math.hypot(nx, ny, nz) || 1;
      return [nx / l, ny / l, nz / l];
    };
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
      const uv: [number, number][] = [[i / U, j / V], [(i + 1) / U, j / V], [(i + 1) / U, (j + 1) / V], [i / U, (j + 1) / V]];
      const p = uv.map(([a, b]) => f(a, b)), nn = uv.map(([a, b]) => nrm(a, b));
      for (const k of [0, 1, 2, 0, 2, 3]) this.vert(p[k]!, nn[k]![0], nn[k]![1], nn[k]![2], pt, 0, 2 + flutter(uv[k]![0], uv[k]![1]));
      for (const k of [0, 2, 1, 0, 3, 2]) this.vert(p[k]!, -nn[k]![0], -nn[k]![1], -nn[k]![2], pt, 0, 2 + flutter(uv[k]![0], uv[k]![1]));
    }
    return this;
  }
  get triangles(): number { return this.pos.length / 9; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 4));
    g.computeBoundingSphere();
    return g;
  }
}
/** Builds near and far versions from one recipe. */
export const lod2 = (make: (g: Geo) => void): [THREE.BufferGeometry, THREE.BufferGeometry] => {
  const hi = new Geo(true), lo = new Geo(false);
  make(hi); make(lo);
  return [hi.build(), lo.build()];
};
