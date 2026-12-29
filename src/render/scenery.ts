import * as THREE from 'three';
import { MAP } from '../config/worldmap';
import { Rng } from '../core/rng';
import { Noise2D } from '../core/noise';
import { Geo, lod2 } from '../models/geo';
import { BUILDINGS } from '../models/buildings';
import type { PropKind } from '../world/props';
import type { World } from '../world/world';
import { InstancePool } from './instances';

const CELL = 48;
interface Scatter { x: number; y: number; z: number; yaw: number; s: number; tilt: number; type: number; rank: number }

function rockGeo(seed: number, hi: boolean): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, hi ? 2 : 1), p = src.getAttribute('position'), ns = new Noise2D(seed), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let k = 0.82 + ns.at(v.x * 1.1 + seed, v.y * 1.1 + v.z) * 0.32 + ns.at(v.z * 2.6, v.x * 2.6 - v.y) * 0.13;
    // Chop with a few planes so the rock reads as fractured, not melted.
    for (const [a, b, c, d] of [[0.7, 0.5, 0.5, 0.72], [-0.6, 0.7, 0.2, 0.7], [0.1, 0.4, -0.9, 0.7], [-0.3, 0.1, 0.95, 0.76]] as const) { const t = (v.x * a + v.y * b + v.z * c) * k; if (t > d) k *= d / t; }
    p.setXYZ(i, v.x * k, v.y * k * 0.72, v.z * k);
  }
  src.computeVertexNormals();
  const n = p.count, col = new Float32Array(n * 3), surf = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const t = 0.8 + ns.at(i * 0.31, 2) * 0.12; col[i * 3] = 0.30 * t; col[i * 3 + 1] = 0.195 * t; col[i * 3 + 2] = 0.12 * t; surf[i * 4 + 2] = 0.12; }
  src.setAttribute('color', new THREE.BufferAttribute(col, 3)); src.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4)); src.deleteAttribute('uv');
  return src;
}
/** Foliage is lit as a soft volume: normals point away from the plant's core instead of along each leaf. */
function soften(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i) * 0.5 + 0.7, p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
const plant = (kind: 'shrub' | 'grass' | 'tree'): [THREE.BufferGeometry, THREE.BufferGeometry] => { const [hi, lo] = foliage(kind); return [soften(hi), soften(lo)]; };
const foliage = (kind: 'shrub' | 'grass' | 'tree'): [THREE.BufferGeometry, THREE.BufferGeometry] => lod2((g: Geo) => {
  const r = new Rng(kind.length * 31), blade = (a: number, l: number, h: number, w: number, color: number, y0 = 0): void => { g.sheet(1, g.hi ? 3 : 2, (u, v) => { const o = v * v * l, ww = w * (1 - v * 0.85) * (u - 0.5); return [Math.cos(a) * o - Math.sin(a) * ww, y0 + v * h, Math.sin(a) * o + Math.cos(a) * ww]; }, {}, { color, heat: 0.05 }, (_u, v) => v * 0.09); };
  if (kind === 'grass') for (let i = 0; i < (g.hi ? 13 : 6); i++) blade(r.range(0, 6.28), r.range(0.12, 0.45), r.range(0.35, 0.8), g.hi ? 0.05 : 0.11, r.pick([0xb39a5e, 0xa08f52, 0xc4a96c]));
  if (kind === 'shrub') {
    for (let i = 0; i < (g.hi ? 7 : 3); i++) { const a = r.range(0, 6.28), t = r.range(0.4, 0.9); g.cyl(0.03, 0.012, 0.9, 4, { x: Math.sin(a) * 0.25, y: 0.38, z: Math.cos(a) * 0.25, rx: Math.cos(a) * t, rz: -Math.sin(a) * t }, { color: 0x5c4630 }); }
    for (let i = 0; i < (g.hi ? 92 : 22); i++) { const a = r.range(0, 6.28), q = r.range(0.1, 0.62); g.sheet(1, 1, (u, v) => { const b = a + (u - 0.5) * (g.hi ? 0.24 : 0.55) * (1 - v * 0.85), d = q + v * 0.3; return [Math.cos(b) * d, 0.18 + q * 0.35 + v * 0.28 + (1 - q) * 0.3, Math.sin(b) * d]; }, {}, { color: r.pick([0x8a7d50, 0x9c8c5c, 0xa99766, 0x7a7048]), heat: 0.05 }, () => 0.04); }
  }
  if (kind === 'tree') {
    g.cyl(0.17, 0.09, 2.0, 7, { y: 0.95, rz: 0.12 }, { color: 0x55422f });
    for (let i = 0; i < (g.hi ? 7 : 4); i++) { const a = i * 1.9, t = r.range(0.5, 1.0), l = r.range(1.2, 2.0), y = r.range(1.4, 2.1); g.cyl(0.07, 0.02, l, 5, { x: Math.sin(a) * l * 0.36, y: y + l * 0.3, z: Math.cos(a) * l * 0.36, rx: Math.cos(a) * t, rz: -Math.sin(a) * t }, { color: 0x5c4833 }); }
    // Sprigs of narrow pointed leaflets: flat crown, broken outline.
    for (let i = 0; i < (g.hi ? 62 : 24); i++) {
      const a = r.range(0, 6.28), q = Math.sqrt(r.next()) * 1.75, y = 2.9 + r.range(-0.25, 0.35) - q * q * 0.09, cx = Math.cos(a) * q, cz = Math.sin(a) * q, turn = r.range(0, 6.28), color = r.pick([0x7d7650, 0x8c8259, 0x6e6846]), n = g.hi ? 5 : 2;
      for (let k = 0; k < n; k++) { const d = turn + (k / n) * 6.283, l = r.range(0.34, 0.6), w = g.hi ? 0.13 : 0.3; g.sheet(1, 2, (u, v) => { const ww = (u - 0.5) * 2 * w * (v < 0.4 ? 0.45 + v * 1.4 : (1 - v) * 1.68), o = v * l; return [cx + Math.cos(d) * o - Math.sin(d) * ww, y + Math.sin(v * 2.4) * 0.09, cz + Math.sin(d) * o + Math.cos(d) * ww]; }, {}, { color }, (_u, v) => v * 0.05); }
    }
  }
});

/** Buildings are placed once per camera move; plants and rocks stream around the player by cell. */
export class Scenery {
  private readonly props = {} as Record<PropKind, InstancePool>;
  private readonly matrices: THREE.Matrix4[] = [];
  private readonly scatter: InstancePool[] = [];
  private readonly cells = new Map<number, Scatter[]>();
  private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly e = new THREE.Euler(); private readonly v = new THREE.Vector3(); private readonly s = new THREE.Vector3();
  private lastX = 1e9; private lastZ = 1e9; private lastA = 9;

  constructor(scene: THREE.Object3D, mat: THREE.Material, private readonly world: World) {
    const counts = new Map<PropKind, number>();
    for (const p of world.props) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
    for (const [k, n] of counts) { const g = BUILDINGS[k](); this.props[k] = new InstancePool(scene, g[0], g[1], mat, n); }
    for (const p of world.props) this.matrices.push(new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z));
    const rocks = [3, 8].map((s) => [rockGeo(s, true), rockGeo(s, false)] as const);
    for (const g of [...rocks, plant('shrub'), plant('grass'), plant('tree')]) this.scatter.push(new InstancePool(scene, g[0], g[1], mat, this.scatter.length === 3 ? 1500 : this.scatter.length === 4 ? 160 : 700, this.scatter.length !== 3));
    this.generate();
  }
  private generate(): void {
    const r = new Rng(4242), ns = new Noise2D(88), t = this.world.terrain, near = new Int32Array(64);
    for (let i = 0; i < 30000; i++) {
      const x = r.spread(MAP.half - 30), z = r.spread(MAP.half - 30), slope = t.slopeAt(x, z, 3), rock = t.sample(t.rock, x, z);
      if (t.sample(t.road, x, z) > 0.05 || t.sample(t.pad, x, z) > 0.35 || this.world.propsNear(x, z, 4, near) > 0) continue;
      const wet = ns.fbm(x / 120, z / 120, 3), roll = r.next();
      let type = -1, s = 1;
      if (slope < 0.75 && roll < 0.09 + rock * 0.45) { if (rock > 0.1 || roll < 0.03) { type = r.chance(0.5) ? 0 : 1; s = 0.18 + r.next() ** 5 * (rock > 0.3 ? 3.2 : 1.2) + r.next() * 0.3; } }
      else if (slope < 0.4 && wet > -0.12) { type = roll > 0.965 && wet > 0.05 ? 4 : roll > 0.7 ? 2 : 3; s = r.range(0.6, 1.35) * (type === 4 ? 1.7 : type === 2 ? 1.75 : 1.5); }
      if (type < 0) continue;
      const key = Math.floor((x + MAP.half) / CELL) * 64 + Math.floor((z + MAP.half) / CELL);
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key)!.push({ x, y: t.heightAt(x, z) - (type < 2 ? s * 0.22 : 0.04), z, yaw: r.range(0, 6.28), s, tilt: r.spread(type < 2 ? 0.4 : 0.1), type, rank: r.next() });
    }
  }
  update(cam: THREE.Camera, lodNear: number, density: number, range: number): void {
    const cx = cam.position.x, cz = cam.position.z, e = cam.matrixWorld.elements, fx = -e[8]!, fz = -e[10]!, a = Math.atan2(fx, fz);
    let da = Math.abs(a - this.lastA); if (da > Math.PI) da = Math.PI * 2 - da;
    if (Math.hypot(cx - this.lastX, cz - this.lastZ) < 7 && da < 0.12) return;
    this.lastX = cx; this.lastZ = cz; this.lastA = a;
    for (const p of Object.values(this.props)) p.begin();
    this.world.props.forEach((p, i) => { const d = Math.hypot(p.x - cx, p.z - cz); if ((p.x - cx) * fx + (p.z - cz) * fz < -70 && d > 90) return; this.props[p.kind].add(this.matrices[i]!, 0, 0.35, 0, p.variant, d > lodNear * 1.25); });
    for (const p of Object.values(this.props)) p.end();
    for (const p of this.scatter) p.begin();
    const n = Math.ceil(range / CELL), ci = Math.floor((cx + MAP.half) / CELL), cj = Math.floor((cz + MAP.half) / CELL);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const list = this.cells.get(i * 64 + j);
      if (!list) continue;
      for (const o of list) {
        const dx = o.x - cx, dz = o.z - cz, d = Math.hypot(dx, dz), big = o.type < 2 && o.s > 1.1, lim = big ? range * 1.6 : o.type === 3 ? range * 0.55 : range;
        if (d > lim || (o.rank > density && !big) || (dx * fx + dz * fz < -18 && d > 24)) continue;
        // Shrink toward the limit instead of popping out.
        const k = o.s * Math.min(1, (lim - d) / (lim * 0.22));
        this.m.compose(this.v.set(o.x, o.y, o.z), this.q.setFromEuler(this.e.set(o.tilt, o.yaw, o.tilt * 0.6)), this.s.set(k, k, k));
        this.scatter[o.type]!.add(this.m, 0, 0.3, 0, o.rank, d > lodNear * 0.35);
      }
    }
    for (const p of this.scatter) p.end();
  }
  invalidate(): void { this.lastX = 1e9; }
}
