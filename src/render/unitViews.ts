import * as THREE from 'three';
import { isInfantry, MAX_UNITS, type UnitKind } from '../config/units';
import { damageStage } from '../combat/damage';
import { approach, clamp, damp, lerp, lerpAngle } from '../core/math';
import { ventOpen } from '../ai/boss';
import { enemyDrone } from '../models/drones';
import { STRUCTURES } from '../models/buildings';
import { bossModel, podModels } from '../models/heavy';
import { aaModel, apcModel, tankModel, truckModel, type VehicleModel } from '../models/vehicles';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';
import type { World } from '../world/world';
import type { Decals } from '../fx/decals';
import { type Particles, PT } from '../fx/particles';
import { InstancePool } from './instances';
import { SoldierViews } from './soldierViews';

interface View {
  serial: number; char: number; heat: number; scroll: number; emit: number; dust: number; trail: number; lx: number; lz: number; dist: number; recoil: number; seenBurst: number;
  /** Detached turret flight. */
  tx: number; ty: number; tz: number; tvx: number; tvy: number; tvz: number; tr: number; tw: number; flying: boolean; landed: boolean; blown: boolean;
}
interface Kit { model: VehicleModel; pools: InstancePool[]; wheels: InstancePool | null }
const S = (r: number): number => (Math.random() * 2 - 1) * r;

/** Draws every unit from simulation state. All matrices are scratch objects; nothing is allocated per frame. */
export class UnitViews {
  private readonly views: View[] = [];
  private readonly kits: Partial<Record<UnitKind, Kit>> = {};
  private readonly single: Record<string, InstancePool> = {};
  private readonly soldiers: SoldierViews;
  private readonly droneRotors: [number, number, number][];
  readonly rotor: InstancePool;
  private readonly m = new THREE.Matrix4(); private readonly hull = new THREE.Matrix4(); private readonly tur = new THREE.Matrix4(); private readonly gun = new THREE.Matrix4(); private readonly t = new THREE.Matrix4();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ'); private readonly v = new THREE.Vector3(); private readonly q = new THREE.Quaternion(); private readonly sc = new THREE.Vector3(1, 1, 1);
  private readonly frustum = new THREE.Frustum(); private readonly pv = new THREE.Matrix4(); private readonly sph = new THREE.Sphere();
  visible = 0;

  constructor(scene: THREE.Object3D, mat: THREE.Material, rotorPool: InstancePool, private readonly world: World, private readonly fx: Particles, private readonly decals: Decals) {
    for (let i = 0; i < MAX_UNITS; i++) this.views.push({ serial: -1, char: 0, heat: 0, scroll: 0, emit: 0, dust: 0, trail: 0, lx: 0, lz: 0, dist: 0, recoil: 0, seenBurst: 0, tx: 0, ty: 0, tz: 0, tvx: 0, tvy: 0, tvz: 0, tr: 0, tw: 0, flying: false, landed: false, blown: false });
    const kit = (k: UnitKind, model: VehicleModel, max: number): void => {
      this.kits[k] = { model, pools: model.parts.map((p) => new InstancePool(scene, p.geo[0], p.geo[1], mat, max)), wheels: model.wheel ? new InstancePool(scene, model.wheel[0], model.wheel[1], mat, max * model.wheels.length) : null };
    };
    kit('tank', tankModel(), 14); kit('apc', apcModel(), 20); kit('aa', aaModel(), 10); kit('truck', truckModel(), 12); kit('boss', bossModel(), 1);
    const one = (id: string, g: [THREE.BufferGeometry, THREE.BufferGeometry], n: number): void => { this.single[id] = new InstancePool(scene, g[0], g[1], mat, n); };
    const pods = podModels();
    one('gunpod', pods.gunpod, 2); one('vent', pods.vent, 2); one('ventdoor', pods.ventdoor, 2);
    for (const k of Object.keys(STRUCTURES) as (keyof typeof STRUCTURES)[]) one(k, STRUCTURES[k](), k === 'fuel' ? 14 : 5);
    const d = enemyDrone(); one('drone', d.body, 16); this.droneRotors = d.rotors; this.rotor = rotorPool;
    this.soldiers = new SoldierViews(scene, mat);
  }

  update(sim: Sim, cam: THREE.PerspectiveCamera, alpha: number, dt: number, lodNear: number): void {
    for (const k of Object.values(this.kits)) { for (const p of k!.pools) p.begin(); k!.wheels?.begin(); }
    for (const p of Object.values(this.single)) p.begin();
    this.soldiers.begin();
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.visible = 0;
    for (const u of sim.units) {
      if (!u.active) continue;
      const view = this.views[u.id]!;
      if (view.serial !== u.serial) this.resetView(view, u);
      const x = lerp(u.px, u.x, alpha), y = lerp(u.py, u.y, alpha), z = lerp(u.pz, u.z, alpha), d = Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z);
      this.emitters(sim, u, view, x, y, z, d, dt);
      // Keep casters just outside the view so their shadows do not pop.
      this.sph.center.set(x, y + 2, z); this.sph.radius = u.spec.hz + 22;
      if (!this.frustum.intersectsSphere(this.sph)) { if (view.flying) this.flyTurret(view, dt); continue; }
      this.visible++;
      const far = d > lodNear;
      if (isInfantry(u.kind)) { this.soldiers.draw(u, x, y, z, lerpAngle(u.pyaw, u.yaw, alpha), dt, d > lodNear * 0.45); continue; }
      this.e.set(lerp(u.ppitch, u.pitch, alpha), lerpAngle(u.pyaw, u.yaw, alpha), lerp(u.proll, u.roll, alpha));
      this.hull.makeRotationFromEuler(this.e).setPosition(x, y, z);
      const sinkFrom = 84, sink = !u.alive && u.deadTime > sinkFrom ? (u.deadTime - sinkFrom) * 0.5 : 0;
      if (sink > 0) this.hull.elements[13]! -= sink;
      if (this.kits[u.kind]) this.drawVehicle(sim, u, view, this.kits[u.kind]!, alpha, dt, far);
      else this.drawStatic(sim, u, view, far, dt);
    }
    for (const k of Object.values(this.kits)) { for (const p of k!.pools) p.end(); k!.wheels?.end(); }
    for (const p of Object.values(this.single)) p.end();
    this.soldiers.end();
  }
  private resetView(v: View, u: Unit): void {
    v.serial = u.serial; v.char = 0; v.heat = 0.6; v.scroll = 0; v.emit = 0; v.dust = 0; v.trail = 0; v.lx = u.x; v.lz = u.z; v.dist = 0; v.recoil = 0; v.seenBurst = 0; v.flying = v.landed = v.blown = false;
    this.soldiers.reset(u.id);
  }

  private drawVehicle(sim: Sim, u: Unit, v: View, kit: Kit, alpha: number, dt: number, far: boolean): void {
    const { model, pools } = kit, tint = (u.serial * 0.37 + u.id * 0.61) % 1;
    v.scroll += u.speed * dt;
    v.char = u.alive ? 0 : approach(v.char, 1, dt * 1.6);
    const gunHot = u.burst > 0 || u.recoil > 0.2 ? 1 : 0.62;
    v.heat = u.alive ? damp(v.heat, Math.max(gunHot, 0.6 + Math.abs(u.speed) * 0.04), 0.8, dt) : Math.max(0, v.heat - dt * 0.02);
    if (!u.alive && !v.blown) { v.blown = true; if (model.parts.length > 1 && u.kind !== 'boss') this.launchTurret(u, v); }
    v.recoil = Math.max(u.recoil, Math.max(0, v.recoil - dt * 3));
    if (u.burst > 0 && u.burst !== v.seenBurst) v.recoil = 0.35;
    v.seenBurst = u.burst;
    if (v.flying) this.flyTurret(v, dt);
    const heat = u.alive ? v.heat : Math.max(0, 1 - u.deadTime / 26);
    model.parts.forEach((p, i) => {
      let out = this.hull;
      if (p.mount === 'turret' || p.mount === 'spin') {
        if (v.flying || v.landed) this.tur.makeRotationFromEuler(this.e.set(v.tr, v.tw, v.tr * 0.6)).setPosition(v.tx, v.ty, v.tz);
        else if (p.mount === 'turret') { this.t.makeRotationY(lerpAngle(u.pturret, u.turret, alpha)).setPosition(p.pivot[0], p.pivot[1], p.pivot[2]); this.tur.multiplyMatrices(this.hull, this.t); }
        out = this.tur;
        if (p.mount === 'spin') { this.t.makeRotationY(u.alive ? sim.time * 2.6 : 0.6).setPosition(p.pivot[0], p.pivot[1] - 0.3, p.pivot[2]); out = this.m.multiplyMatrices(this.tur, this.t); }
      } else if (p.mount === 'gun') {
        const g = u.alive ? lerp(u.pgun, u.gun, alpha) : -0.18, kick = v.recoil * (u.kind === 'tank' ? 0.55 : u.kind === 'boss' ? 0.5 : 0.18);
        this.t.makeRotationX(g).setPosition(p.pivot[0], p.pivot[1], p.pivot[2]); this.gun.multiplyMatrices(this.tur, this.t);
        this.t.makeTranslation(0, 0, kick); out = this.gun.multiply(this.t);
      }
      pools[i]!.add(out, v.char, heat, v.scroll, tint, far);
    });
    if (kit.wheels) this.drawWheels(u, v, kit, heat, far);
  }
  private drawWheels(u: Unit, v: View, kit: Kit, heat: number, far: boolean): void {
    const w = kit.model.wheels;
    for (let i = 0; i < w.length; i++) {
      const [wx, wy, wz, r, travel] = w[i]!;
      // Suspension: each wheel drops or lifts toward the ground under it.
      let lift = 0;
      if (travel > 0 && !far) { this.v.set(wx, 0, wz).applyMatrix4(this.hull); lift = clamp(this.world.ground(this.v.x, this.v.z) - this.v.y, -travel, travel); }
      if (!u.alive && i % 3 === 1) continue;
      this.q.setFromEuler(this.e.set(-v.scroll / r, 0, 0));
      this.t.compose(this.v.set(wx, wy + lift, wz), this.q, this.sc.set(1, r, r));
      kit.wheels!.add(this.m.multiplyMatrices(this.hull, this.t), v.char, heat, 0, 0.5, far);
    }
    this.sc.set(1, 1, 1);
  }
  private launchTurret(u: Unit, v: View): void {
    v.flying = true; v.tx = u.x; v.ty = u.y + 1.6; v.tz = u.z; const p = 6 + Math.random() * 5;
    v.tvx = u.hitX * 3.4 + S(2.5); v.tvz = u.hitZ * 3.4 + S(2.5); v.tvy = p; v.tr = 0; v.tw = u.yaw + u.turret;
  }
  private flyTurret(v: View, dt: number): void {
    v.tvy -= 11 * dt; v.tx += v.tvx * dt; v.ty += v.tvy * dt; v.tz += v.tvz * dt; v.tr += dt * 2.4; v.tw += dt * 1.5;
    const g = this.world.ground(v.tx, v.tz) + 0.25;
    if (v.ty > g || v.tvy > 0) return;
    v.ty = g;
    for (let i = 0; i < 8; i++) this.fx.spawn(PT.dust, v.tx + S(1), g + 0.2, v.tz + S(1), S(4), 1.5, S(4), 1.3, 0.5, 2.4, 0.66, 0.5, 0.34, 0.5, 2, 0, 0.5);
    if (v.tvy < -4) { v.tvy *= -0.3; v.tvx *= 0.5; v.tvz *= 0.5; } else { v.flying = false; v.landed = true; v.tr = Math.round(v.tr / Math.PI) * Math.PI + 0.22; v.ty = g + (Math.round(v.tr / Math.PI) % 2 ? 0.7 : 0); }
  }

  private drawStatic(sim: Sim, u: Unit, v: View, far: boolean, dt: number): void {
    const s = this.single;
    v.char = u.alive ? 0 : approach(v.char, 1, dt * 1.6);
    const heat = u.alive ? 0.6 : Math.max(0, 1 - u.deadTime / 26);
    switch (u.kind) {
      case 'fuel':
        if (!u.alive) { this.t.makeScale(1.04, 0.32, 1.04); this.hull.multiply(this.t); }
        s.fuel!.add(this.hull, v.char, heat * 0.5, 0, 0.2, far); break;
      case 'target': if (u.alive) s.target!.add(this.hull, 0, 0.3, 0, 0.1, far); break;
      case 'radar':
        s.radarBase!.add(this.hull, v.char, heat, 0, 0.3, far);
        this.t.makeRotationFromEuler(this.e.set(u.alive ? 0 : 0.9, u.alive ? sim.time * 0.7 : 0.4, 0)).setPosition(0, u.alive ? 5.8 : 3.4, u.alive ? 0 : 2.2);
        s.radarDish!.add(this.m.multiplyMatrices(this.hull, this.t), v.char, heat, 0, 0.3, far); break;
      case 'relay':
        s.relayBase!.add(this.hull, v.char, 0.5, 0, 0.7, far);
        for (const a of [0.4, 3.3]) { this.t.makeRotationY(a + Math.sin(sim.time * 0.15) * 0.3).setPosition(Math.sin(a) * 0.4, a > 1 ? 5.6 : 6.6, Math.cos(a) * 0.4); s.relayDish!.add(this.m.multiplyMatrices(this.hull, this.t), v.char, 0.3, 0, 0.7, far); } break;
      case 'pod': this.drawPod(sim, u, v, far); break;
      case 'drone':
        s.drone!.add(this.hull, v.char, 1, 0, u.id * 0.1, far);
        for (const [x, y, z] of this.droneRotors) { this.t.makeRotationY(u.alive ? sim.time * 38 : 0); this.t.scale(this.v.setScalar(0.42)); this.t.setPosition(x, y + 0.05, z); this.rotor.add(this.m.multiplyMatrices(this.hull, this.t), 0, u.alive ? 1 : 0, 0, 0); } break;
      default: break;
    }
  }
  private drawPod(sim: Sim, u: Unit, v: View, far: boolean): void {
    // Pods ride on the platform, so take the platform's tilt from its own transform.
    if (u.tag === 'pod0' || u.tag === 'pod1') { this.single.gunpod!.add(this.hull, v.char, 1, 0, 0.4, far); return; }
    this.single.vent!.add(this.hull, v.char, 1, 0, 0.4, far);
    if (!u.alive) return;
    v.recoil = damp(v.recoil, !u.invulnerable && ventOpen(sim.time) ? 1 : 0, 5, 1 / 60);
    this.t.makeRotationX(-v.recoil * 1.9).setPosition(0, 1.3 + v.recoil * 1.5, 1.55 + v.recoil * 0.2);
    this.single.ventdoor!.add(this.m.multiplyMatrices(this.hull, this.t), 0, 0.3, 0, 0.4, far);
  }

  /** Damage smoke, wreck columns, driving dust and track marks. */
  private emitters(sim: Sim, u: Unit, v: View, x: number, y: number, z: number, d: number, dt: number): void {
    if (isInfantry(u.kind)) return;
    const fx = this.fx, k = this.kits[u.kind];
    v.emit -= dt;
    if (!u.alive) {
      if (u.kind === 'target' || u.kind === 'pod' || u.kind === 'drone' || v.emit > 0 || u.deadTime > 80) return;
      const old = u.deadTime, big = u.kind === 'fuel' || u.kind === 'boss' ? 1.7 : 1;
      v.emit = d > 350 ? 0.42 : 0.2 + old * 0.003;
      const sh = 0.06 + old * 0.0016;
      fx.spawn(PT.smoke, x + S(0.8), y + 1.8, z + S(0.8), S(0.5), 3.2 + Math.random() * 1.6, S(0.5), 6 + Math.random() * 3.5, 1 * big, (4.4 + Math.random() * 2) * big, sh, sh * 0.92, sh * 0.85, 0.62 * (1 - old / 95), 0.35, 0.35, 0.55);
      if (old < 30 && d < 260) for (let i = 0; i < 2; i++) fx.spawn(PT.fire, x + S(1.1), y + 1.2 + Math.random() * 0.6, z + S(1.1), S(0.5), 2.2 + Math.random() * 1.6, S(0.5), 0.55 + Math.random() * 0.4, 0.5 * big, 0.95 * big * (1 - old / 45), 1, 1, 1, 0.95, 0.5, 1, 0.35);
      return;
    }
    const stage = u.team === 'neutral' || u.kind === 'target' ? 0 : damageStage(u.hp, u.maxHp);
    if (stage > 0 && v.emit <= 0 && d < 380) {
      v.emit = stage === 1 ? 0.5 : stage === 2 ? 0.16 : 0.09;
      const oy = y + u.mid * 1.5;
      if (stage === 1 || Math.random() < 0.2) for (let i = 0; i < 3; i++) fx.spawn(PT.streak, x + S(1), oy, z + S(1), S(3), 2 + Math.random() * 3, S(3), 0.45, 0.025, 0.2, 5, 2.6, 0.8, 1, 0.8, -12, 0);
      if (stage >= 2) { const c = stage === 3 ? 0.09 : 0.3; fx.spawn(PT.smoke, x + S(0.6), oy, z + S(0.6), S(0.4), 2 + Math.random(), S(0.4), 2.6 + Math.random(), 0.5, 2.3, c, c * 0.95, c * 0.9, 0.55, 0.6, 0.4, 0.7); }
      if (stage === 3) fx.spawn(PT.fire, x + S(0.7), oy - 0.2, z + S(0.7), S(0.3), 1.8, S(0.3), 0.5 + Math.random() * 0.3, 0.35, 0.8, 1, 1, 1, 0.95, 0.5, 1, 0.4);
    }
    if (!k || Math.abs(u.speed) < 0.6) return;
    const moved = Math.hypot(u.x - v.lx, u.z - v.lz);
    if (moved > (u.kind === 'truck' || u.kind === 'apc' ? 2.2 : 1.6)) {
      const w = k.model.wheels.length ? k.model.wheels[0]![0] : 5, c = Math.cos(u.yaw), s = Math.sin(u.yaw);
      if (moved < 6) for (const sd of [-1, 1]) this.decals.trail(v.lx + c * w * sd, v.lz - s * w * sd, u.x + c * w * sd, u.z - s * w * sd, u.kind === 'boss' ? 2.4 : 0.62, v.dist, u.kind === 'truck' || u.kind === 'apc' ? 0.6 : 1);
      v.lx = u.x; v.lz = u.z; v.dist += moved;
    }
    v.dust += Math.abs(u.speed) * dt * (d < 300 ? 0.75 : 0.35);
    while (v.dust > 1) { v.dust -= 1; const s = Math.sin(u.yaw), c = Math.cos(u.yaw), b = u.spec.hz * 0.9, o = S(u.spec.hx); fx.spawn(PT.dust, x + s * b + c * o, y + 0.4, z + c * b - s * o, S(0.8) + u.vx * 0.15, 0.8 + Math.random() * 0.8, S(0.8) + u.vz * 0.15, 2.2 + Math.random() * 1.4, 0.7, 3.1 + Math.random(), 0.7, 0.54, 0.37, 0.36, 0.9, 0.1, 0.65); }
    if (Math.random() < dt * 5 && d < 200) { const [ex, ey, ez] = k.model.exhaust, s = Math.sin(u.yaw), c = Math.cos(u.yaw); fx.spawn(PT.smoke, x + c * ex + s * ez, y + ey, z - s * ex + c * ez, S(0.3), 1.2, S(0.3), 1, 0.15, 0.9, 0.2, 0.18, 0.16, 0.3, 1.5, 0.4, 0.7); }
    void sim;
  }
}
