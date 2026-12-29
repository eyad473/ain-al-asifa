import type * as THREE from 'three';
import { MAX_UNITS } from '../config/units';
import { approach, damp, wrapAngle } from '../core/math';
import type { Unit } from '../entities/unit';
import { boneOut, BONES, type Bone, soldierParts, solveBones, solvePose } from '../models/soldier';
import { InstancePool } from './instances';

const MAX = 48;
interface Anim { aim: number; crouch: number; fall: number; fv: number; recoil: number; burst: number; sink: number }
/** Instanced skeletal soldiers: pose blending on the CPU, one draw call per bone type. */
export class SoldierViews {
  private readonly pools = {} as Record<Bone, InstancePool>;
  private readonly anim: Anim[] = Array.from({ length: MAX_UNITS }, () => ({ aim: 0, crouch: 0, fall: 0, fv: 0, recoil: 0, burst: 0, sink: 0 }));
  constructor(scene: THREE.Object3D, mat: THREE.Material) {
    const g = soldierParts();
    for (const b of BONES) this.pools[b] = new InstancePool(scene, g[b][0], g[b][1], mat, b === 'torso' || b === 'head' || b === 'rifle' || b === 'tube' ? MAX : MAX * 2);
  }
  begin(): void { for (const b of BONES) this.pools[b].begin(); }
  end(): void { for (const b of BONES) this.pools[b].end(); }
  reset(id: number): void { const a = this.anim[id]!; a.aim = a.crouch = a.fall = a.fv = a.recoil = a.sink = 0; a.burst = 0; }

  draw(u: Unit, x: number, y: number, z: number, yaw: number, dt: number, far: boolean): void {
    const a = this.anim[u.id]!, combat = u.alive && (u.state === 'engage' || u.state === 'cover' || u.state === 'suspicious' || u.tell > 0);
    a.aim = damp(a.aim, combat && u.speed < 3.2 ? 1 : 0, 9, dt);
    a.crouch = damp(a.crouch, u.alive ? u.crouch * (u.kind === 'rocket' && u.tell > 0 ? 0.9 : 1) : a.crouch * 0.4, 7, dt);
    if (u.burst !== a.burst) { a.burst = u.burst; if (u.burst > 0) a.recoil = 1; }
    if (u.recoil > 0.9) a.recoil = 2;
    a.recoil = approach(a.recoil, 0, dt * 9);
    if (!u.alive) {
      // A simple toppling pendulum: gravity accelerates the lean, the ground stops it with one small bounce.
      a.fv += (3.2 + a.fall * 9) * dt; a.fall += a.fv * dt;
      if (a.fall > 1) { a.fall = 1; a.fv = a.fv > 1.6 ? -a.fv * 0.16 : 0; }
      if (u.deadTime > 4.6) a.sink += dt * 0.28;
    }
    const pitch = a.aim * u.gun, tube = u.kind === 'rocket';
    const pose = solvePose({ speed: u.speed, phase: u.phase, aim: a.aim, crouch: a.crouch, fall: Math.max(0, a.fall), pitch: u.gun, tube, recoil: a.recoil });
    const push = u.alive ? 0 : Math.min(1, u.deadTime * 2.2) * 0.5;
    // Fall away from the shot: direction expressed relative to the soldier's facing.
    const dir = wrapAngle(Math.atan2(u.hitX, u.hitZ) - yaw);
    solveBones(pose, x + u.hitX * push, y - a.sink, z + u.hitZ * push, yaw + u.turret * 0.4, Math.max(0, a.fall), dir, tube, pitch);
    const heat = u.alive ? 1 : Math.max(0, 1 - u.deadTime / 8), tint = (u.serial * 0.31) % 1;
    for (const b of BONES) {
      if ((b === 'rifle' && tube) || (b === 'tube' && !tube)) continue;
      for (const m of boneOut[b]) this.pools[b].add(m, 0, heat, 0, tint, far);
    }
  }
}
