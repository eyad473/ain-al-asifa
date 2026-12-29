import * as THREE from 'three';
import { InstancePool } from '../render/instances';
import { Geo } from '../models/geo';
import type { World } from '../world/world';
import type { Particles } from './particles';
import { PT } from './particles';

const KINDS = ['plate', 'chunk', 'wheel', 'beam'] as const;
type DebrisKind = (typeof KINDS)[number];
const MAX = 110;
interface Piece { on: boolean; kind: DebrisKind; x: number; y: number; z: number; vx: number; vy: number; vz: number; q: THREE.Quaternion; wx: number; wy: number; wz: number; s: number; age: number; life: number; smoke: number; heat: number }

/** Thrown parts with bounce, roll and a short smoke tail. Pooled; the oldest piece is reused. */
export class Debris {
  private readonly pieces: Piece[] = [];
  private readonly pools: Record<DebrisKind, InstancePool>;
  private next = 0;
  private readonly m = new THREE.Matrix4(); private readonly v = new THREE.Vector3(); private readonly sc = new THREE.Vector3(); private readonly dq = new THREE.Quaternion(); private readonly ax = new THREE.Vector3();
  constructor(scene: THREE.Object3D, mat: THREE.Material, private readonly world: World, private readonly fx: Particles) {
    const g = (f: (b: Geo) => void): THREE.BufferGeometry => { const b = new Geo(true); f(b); return b.build(); };
    const mk = (geo: THREE.BufferGeometry, n: number): InstancePool => new InstancePool(scene, geo, null, mat, n);
    this.pools = {
      plate: mk(g((b) => { b.box(0.95, 0.07, 0.6, {}, { color: 0x9c8560, camo: 1, bevel: 0.02 }); b.box(0.3, 0.08, 0.06, { y: 0.05 }, { color: 0x3a332a }); }), 60),
      chunk: mk(g((b) => { b.box(0.4, 0.3, 0.45, { rx: 0.3 }, { color: 0x5a4a34, bevel: 0.07 }, 0.08, 0.05); b.box(0.2, 0.25, 0.2, { x: 0.2, y: 0.1, rz: 0.6 }, { color: 0x3a332a }); }), 60),
      wheel: mk(g((b) => { b.axle(0.42, 0.32, 12, {}, { color: 0x1c1a18 }); b.axle(0.28, 0.35, 10, {}, { color: 0x6f6148 }); }), 30),
      beam: mk(g((b) => { b.box(0.1, 0.1, 1.5, {}, { color: 0x4d4a44 }); b.box(0.24, 0.05, 0.2, { z: 0.6 }, { color: 0x4d4a44 }); }), 30),
    };
    for (let i = 0; i < MAX; i++) this.pieces.push({ on: false, kind: 'plate', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, q: new THREE.Quaternion(), wx: 0, wy: 0, wz: 0, s: 1, age: 0, life: 1, smoke: 0, heat: 1 });
  }
  burst(x: number, y: number, z: number, n: number, power: number, scale: number, wheels: number): void {
    for (let i = 0; i < n; i++) {
      const p = this.pieces[this.next]!; this.next = (this.next + 1) % MAX;
      const a = Math.random() * Math.PI * 2, up = 0.55 + Math.random() * 0.9, out = 0.35 + Math.random() * 0.8;
      p.on = true; p.kind = i < wheels ? 'wheel' : Math.random() < 0.45 ? 'plate' : Math.random() < 0.65 ? 'chunk' : 'beam';
      p.x = x + Math.cos(a) * scale; p.y = y + 0.4; p.z = z + Math.sin(a) * scale;
      p.vx = Math.cos(a) * power * out; p.vy = power * up; p.vz = Math.sin(a) * power * out;
      p.wx = (Math.random() - 0.5) * 16; p.wy = (Math.random() - 0.5) * 12; p.wz = (Math.random() - 0.5) * 16;
      p.q.set(Math.random(), Math.random(), Math.random(), 1).normalize();
      p.s = (0.55 + Math.random() * 0.8) * Math.min(1.7, scale * 0.6); p.age = 0; p.life = 22 + Math.random() * 14; p.smoke = i % 3 === 0 ? 1.3 : 0; p.heat = 1;
    }
  }
  update(dt: number): void {
    for (const k of KINDS) this.pools[k].begin();
    for (const p of this.pieces) {
      if (!p.on) continue;
      p.age += dt; p.heat = Math.max(0, p.heat - dt * 0.09);
      if (p.age > p.life) { p.on = false; continue; }
      const g = this.world.ground(p.x, p.z) + 0.12 * p.s;
      if (p.vy !== 0 || p.y > g + 0.02) {
        p.vy -= 13 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const w = Math.hypot(p.wx, p.wy, p.wz);
        if (w > 0.01) p.q.premultiply(this.dq.setFromAxisAngle(this.ax.set(p.wx / w, p.wy / w, p.wz / w), w * dt));
        if (p.y < g) {
          p.y = g;
          if (Math.abs(p.vy) > 2.5) { this.fx.spawn(PT.dust, p.x, g, p.z, 0, 1, 0, 0.8, 0.3, 1.2 * p.s, 0.62, 0.47, 0.32, 0.4, 2, 0, 0.5); p.vy *= -0.36; p.vx *= 0.6; p.vz *= 0.6; p.wx *= 0.55; p.wy *= 0.55; p.wz *= 0.55; }
          else { p.vy = 0; const f = Math.max(0, 1 - 5 * dt); p.vx *= f; p.vz *= f; p.wx = p.wy = p.wz = 0; if (Math.hypot(p.vx, p.vz) < 0.2) p.vx = p.vz = 0; }
        }
        if (p.smoke > 0) { p.smoke -= dt; if (Math.random() < dt * 22) this.fx.spawn(PT.smoke, p.x, p.y, p.z, 0, 0.5, 0, 1.1, 0.18, 0.8, 0.12, 0.1, 0.09, 0.45, 1, 0.5, 0.6); }
      }
      const sink = Math.max(0, p.age - p.life + 2) * 0.25;
      this.m.compose(this.v.set(p.x, p.y - sink, p.z), p.q, this.sc.setScalar(p.s));
      this.pools[p.kind].add(this.m, 0.75, p.heat, 0, p.s);
    }
    for (const k of KINDS) this.pools[k].end();
  }
  clear(): void { for (const p of this.pieces) p.on = false; }
}
