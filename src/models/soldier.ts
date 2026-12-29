import * as THREE from 'three';
import { clamp, lerp } from '../core/math';
import { lod2 } from './geo';

type Pair = [THREE.BufferGeometry, THREE.BufferGeometry];
export const BONES = ['torso', 'head', 'armU', 'armL', 'legU', 'legL', 'rifle', 'tube'] as const;
export type Bone = (typeof BONES)[number];
const CLOTH = 0xa58f64, VEST = 0x73674a, SKIN = 0x7a5a42, BOOT = 0x463829;

/** Rigid pieces that overlap at the joints; each is modelled at its own pivot. */
export function soldierParts(): Record<Bone, Pair> {
  const cloth = { color: CLOTH, camo: 0.7, heat: 0.75 }, vest = { color: VEST, bevel: 0.02, heat: 0.45 };
  return {
    // Pivot: pelvis.
    torso: lod2((g) => {
      g.cyl(0.155, 0.17, 0.2, 9, { y: 0.02 }, cloth); g.cyl(0.165, 0.2, 0.42, 9, { y: 0.3 }, cloth);
      g.box(0.4, 0.4, 0.27, { y: 0.33 }, vest, 0.03, 0.02); g.box(0.34, 0.42, 0.18, { y: 0.34, z: 0.2 }, { color: 0x85754f, bevel: 0.04 }, 0.03, 0.04);
      if (g.hi) { for (let i = -1; i <= 1; i++) g.box(0.1, 0.13, 0.07, { x: i * 0.115, y: 0.24, z: -0.165 }, { color: 0x453d2b, bevel: 0.012 }); g.axle(0.07, 0.36, 8, { y: 0.6, z: 0.2 }, { color: 0x8c7c54 }); g.box(0.07, 0.14, 0.05, { x: 0.15, y: 0.46, z: -0.15 }, { color: 0x1f1c18 }); g.cyl(0.17, 0.165, 0.06, 9, { y: 0.1 }, { color: BOOT }); g.cyl(0.004, 0.004, 0.4, 4, { x: -0.13, y: 0.75, z: 0.26 }, { color: 0x1c1a17 }); }
    }),
    head: lod2((g) => {
      g.cyl(0.055, 0.06, 0.12, 7, { y: 0.02 }, { color: SKIN, heat: 1 }); g.sphere(0.1, { y: 0.14 }, { color: SKIN, heat: 1 }, 1.15);
      g.sphere(0.145, { y: 0.17, z: 0.012 }, { color: 0x7d6b48, camo: 0.6, heat: 0.35 }, 0.92, 0, Math.PI * 0.56); g.cyl(0.15, 0.142, 0.03, 12, { y: 0.155, z: 0.012 }, { color: 0x6b5b3d, heat: 0.35 });
      g.box(0.17, 0.055, 0.06, { y: 0.15, z: -0.095 }, { color: 0x1d2224, bevel: 0.015 }); if (g.hi) { g.box(0.05, 0.05, 0.05, { y: 0.24, z: -0.13 }, { color: 0x2a2620 }); g.box(0.15, 0.07, 0.05, { y: 0.075, z: -0.075 }, { color: 0x6b5b3d }); }
    }),
    armU: lod2((g) => { g.sphere(0.075, {}, cloth); g.cyl(0.05, 0.068, 0.27, 8, { y: -0.14 }, cloth); }),
    armL: lod2((g) => { g.sphere(0.052, {}, cloth); g.cyl(0.036, 0.05, 0.25, 8, { y: -0.12 }, cloth); g.box(0.065, 0.1, 0.075, { y: -0.28 }, { color: 0x3a3022, bevel: 0.02, heat: 0.8 }); }),
    legU: lod2((g) => { g.sphere(0.092, {}, cloth); g.cyl(0.066, 0.09, 0.42, 8, { y: -0.21 }, cloth); if (g.hi) g.box(0.06, 0.14, 0.13, { x: 0.075, y: -0.18 }, { color: 0x85754f, bevel: 0.015 }); }),
    legL: lod2((g) => { g.sphere(0.068, {}, cloth); g.box(0.1, 0.12, 0.05, { y: -0.01, z: -0.06 }, vest); g.cyl(0.048, 0.064, 0.34, 8, { y: -0.17 }, cloth); g.cyl(0.056, 0.058, 0.14, 8, { y: -0.34 }, { color: BOOT }); g.box(0.1, 0.09, 0.26, { y: -0.405, z: -0.045 }, { color: BOOT, bevel: 0.025 }); }),
    // Pivot: right-hand grip, muzzle toward -Z.
    rifle: lod2((g) => { const k = { color: 0x24211d, bevel: 0.008, heat: 0.3 }; g.box(0.05, 0.085, 0.34, { y: 0.05, z: -0.1 }, k); g.box(0.045, 0.1, 0.22, { y: 0.03, z: 0.2 }, k); g.tube(0.013, 0.012, 0.4, 7, { y: 0.06, z: -0.46 }, { ...k, heat: 1 }); g.box(0.045, 0.055, 0.22, { y: 0.055, z: -0.34 }, { color: 0x5a4a30 }); g.box(0.03, 0.17, 0.06, { y: -0.05, z: -0.14, rx: 0.25 }, k); if (g.hi) { g.box(0.03, 0.05, 0.1, { y: 0.12, z: -0.08 }, k); g.box(0.03, 0.09, 0.035, { y: -0.03, rx: -0.3 }, k); } }),
    tube: lod2((g) => { g.tube(0.06, 0.06, 1.15, 10, { y: 0.12, z: -0.05 }, { color: 0x4e4a33, heat: 0.3 }); g.tube(0.055, 0.1, 0.22, 10, { y: 0.12, z: 0.62 }, { color: 0x3b3728 }, ); g.tube(0.075, 0.012, 0.3, 9, { y: 0.12, z: -0.74 }, { color: 0x8a4a22 }); g.box(0.04, 0.13, 0.05, { y: 0.0, z: -0.05 }, { color: 0x24211d }); g.box(0.07, 0.09, 0.1, { x: -0.08, y: 0.18, z: -0.15 }, { color: 0x24211d }); }),
  };
}

/** Joint angles in radians. Arms and legs swing about X; `spread` splays about Z. */
export interface Pose {
  hip: number; lean: number; twist: number; head: number;
  aru: number; arl: number; ars: number; alu: number; all: number; als: number;
  lru: number; lrl: number; llu: number; lll: number; splay: number; gun: number;
}
const P = (p: Partial<Pose>): Pose => ({ hip: 0.92, lean: 0, twist: 0, head: 0, aru: 0, arl: 0, ars: 0, alu: 0, all: 0, als: 0, lru: 0, lrl: 0, llu: 0, lll: 0, splay: 0.08, gun: 0, ...p });
const STAND = P({ lean: -0.04, aru: 0.35, arl: 1.25, ars: -0.25, alu: 0.75, all: 0.95, als: 0.55, gun: -0.55, lru: 0.05, llu: -0.05 });
const AIM = P({ hip: 0.89, lean: -0.13, twist: 0.35, aru: 1.05, arl: 1.15, ars: 0.35, alu: 1.35, all: 0.35, als: 0.28, lru: -0.25, lrl: -0.15, llu: 0.3, lll: -0.3, splay: 0.12 });
const CROUCH = P({ hip: 0.56, lean: -0.24, twist: 0.3, aru: 1.0, arl: 1.2, ars: 0.35, alu: 1.4, all: 0.3, als: 0.25, lru: -0.2, lrl: -1.62, llu: 1.45, lll: -1.55, splay: 0.16 });
const FALLEN = P({ hip: 0.17, lean: 0.12, aru: 1.7, arl: 0.5, ars: 0.9, alu: 0.5, all: 0.8, als: 0.9, lru: 0.35, lrl: -0.7, llu: -0.05, lll: -0.2, splay: 0.22, head: -0.3 });
const KEYS = Object.keys(STAND) as (keyof Pose)[];
const out: Pose = { ...STAND };
const mixInto = (b: Pose, t: number): void => { if (t > 0.001) for (const k of KEYS) out[k] = lerp(out[k], b[k], Math.min(1, t)); };
const gait: Pose = { ...STAND };

export interface SoldierAnim { speed: number; phase: number; aim: number; crouch: number; fall: number; pitch: number; tube: boolean; recoil: number }
/** Blends stand, gait, aim, crouch and fall into the shared output pose. */
export function solvePose(a: SoldierAnim): Pose {
  Object.assign(out, STAND);
  const move = clamp(a.speed / 1.6, 0, 1), run = clamp((a.speed - 2) / 2, 0, 1);
  if (move > 0.01) {
    const ph = a.phase * lerp(3.3, 2.35, run), s = Math.sin(ph), c = Math.cos(ph), amp = lerp(0.45, 0.95, run);
    Object.assign(gait, STAND);
    gait.lru = s * amp + run * 0.15; gait.llu = -s * amp + run * 0.15;
    gait.lrl = -Math.max(0, c) * lerp(0.7, 1.6, run) - 0.1; gait.lll = -Math.max(0, -c) * lerp(0.7, 1.6, run) - 0.1;
    gait.hip = 0.9 - 0.02 * Math.abs(s) - run * 0.05 + Math.abs(c) * 0.03; gait.lean = -0.08 - run * 0.24;
    gait.twist = s * 0.12; gait.aru = 0.45 - s * 0.18; gait.alu = 0.9 + s * 0.18; gait.gun = -0.5;
    mixInto(gait, move);
  }
  mixInto(AIM, a.aim * (1 - a.crouch) * (1 - move * 0.45));
  mixInto(CROUCH, a.crouch * (1 - move));
  if (a.aim > 0) { out.aru += a.pitch * a.aim * 0.85; out.alu += a.pitch * a.aim * 0.85; out.lean += a.pitch * a.aim * 0.22; out.gun = lerp(out.gun, 0, a.aim); out.head += a.pitch * a.aim * 0.5; }
  out.arl += a.recoil * 0.14;
  mixInto(FALLEN, a.fall);
  return out;
}

const M = (): THREE.Matrix4 => new THREE.Matrix4();
const root = M(), pel = M(), tor = M(), tmp = M(), up = M(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
export const boneOut: Record<Bone, THREE.Matrix4[]> = { torso: [M()], head: [M()], armU: [M(), M()], armL: [M(), M()], legU: [M(), M()], legL: [M(), M()], rifle: [M()], tube: [M()] };
const local = (o: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number): THREE.Matrix4 => { o.makeRotationFromEuler(eul.set(rx, ry, rz)); return o.setPosition(x, y, z); };

/** Forward kinematics: fills `boneOut` with world matrices. `drop` tips the body for a fall along (fx, fz). */
export function solveBones(p: Pose, x: number, y: number, z: number, yaw: number, fall: number, fallDir: number, tube: boolean, pitch: number): void {
  local(root, x, y, z, 0, yaw, 0);
  if (fall > 0) root.multiply(local(tmp, 0, 0, 0, 0, fallDir, 0)).multiply(local(tmp, 0, 0, 0, fall * 1.5, 0, 0)).multiply(local(tmp, 0, 0, 0, 0, -fallDir, 0));
  pel.multiplyMatrices(root, local(tmp, 0, lerp(p.hip, 0.92, fall), 0, 0, 0, 0));
  tor.multiplyMatrices(pel, local(tmp, 0, 0, 0, p.lean, -p.twist, 0));
  boneOut.torso[0]!.copy(tor);
  boneOut.head[0]!.multiplyMatrices(tor, local(tmp, 0, 0.56, 0, p.head - p.lean, p.twist, 0));
  for (const s of [1, -1] as const) {
    const i = s > 0 ? 0 : 1, au = s > 0 ? p.aru : p.alu, al = s > 0 ? p.arl : p.all, sp = s > 0 ? p.ars : p.als;
    up.multiplyMatrices(tor, local(tmp, s * 0.23, 0.48, 0, au, s * sp, s * 0.12)); boneOut.armU[i]!.copy(up);
    boneOut.armL[i]!.multiplyMatrices(up, local(tmp, 0, -0.28, 0, al, 0, 0));
    const lu = s > 0 ? p.lru : p.llu, ll = s > 0 ? p.lrl : p.lll;
    up.multiplyMatrices(pel, local(tmp, s * 0.1, -0.03, 0, lu, 0, s * p.splay)); boneOut.legU[i]!.copy(up);
    boneOut.legL[i]!.multiplyMatrices(up, local(tmp, 0, -0.43, 0, ll, 0, -s * p.splay * 0.7));
  }
  // The weapon follows the right hand's position but points where the soldier aims.
  const h = boneOut.armL[0]!.elements, k = boneOut[tube ? 'tube' : 'rifle'][0]!;
  const hx = h[12]! - h[4]! * 0.28, hy = h[13]! - h[5]! * 0.28, hz = h[14]! - h[6]! * 0.28;
  if (fall > 0.05) k.copy(boneOut.armL[0]!).multiply(local(tmp, 0, -0.28, 0, -1.4, 0, 0));
  else local(k, hx, hy + (tube ? 0.02 : 0), hz, pitch + p.gun, yaw + p.gun * -0.9, 0);
}
