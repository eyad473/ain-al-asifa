import type * as THREE from 'three';
import type { DroneId } from '../config/player';
import { type Geo, lod2, type Paint } from './geo';

type Pair = [THREE.BufferGeometry, THREE.BufferGeometry];
export interface DroneModel { body: Pair; camera: Pair; rotors: [number, number, number][]; rotorR: number }
const both = (f: (s: 1 | -1) => void): void => { f(1); f(-1); };
const carbon: Paint = { color: 0x23211f, bevel: 0.012 };
const alloy: Paint = { color: 0x6b655c, bevel: 0.01 };
const accent: Paint = { color: 0xb5581f, bevel: 0.012 };

function rotorPod(g: Geo, x: number, y: number, z: number, r: number): void {
  g.cyl(0.055, 0.062, 0.1, 12, { x, y: y - 0.03, z }, { ...alloy, heat: 1 }); g.cyl(0.03, 0.03, 0.05, 8, { x, y: y + 0.04, z }, accent);
  if (g.hi) g.cyl(0.018, 0.012, 0.14, 6, { x, y: y - 0.14, z }, carbon);
  void r;
}
/** Three airframes share the parts but differ in plan shape: X4 racer, X4 gunship, H6 heavy lifter. */
export function playerDrone(id: DroneId): DroneModel {
  const heavy = id === 'heavy', light = id === 'light', r = heavy ? 0.3 : light ? 0.27 : 0.33;
  const rotors: [number, number, number][] = [];
  if (heavy) for (const z of [-0.62, 0, 0.62]) both((s) => rotors.push([s * (z === 0 ? 0.78 : 0.62), 0.1, z]));
  else for (const z of [-1, 1]) both((s) => rotors.push([s * (light ? 0.5 : 0.56), 0.09, z * (light ? 0.44 : 0.52)]));
  const body = lod2((g) => {
    g.prism([[-0.44, -0.02], [-0.3, 0.09], [0.12, 0.13], [0.4, 0.07], [0.42, -0.05], [-0.3, -0.08]], heavy ? 0.36 : light ? 0.2 : 0.28, {}, { ...carbon, bevel: 0.025 });
    g.box(heavy ? 0.3 : 0.2, 0.08, 0.34, { y: 0.14, z: 0.1 }, { color: 0x4d4538, heat: 0.5, bevel: 0.015 }); g.box(0.21, 0.02, 0.05, { y: 0.185, z: 0.1 }, accent);
    for (const [x, y, z] of rotors) {
      const l = Math.hypot(x, z), a = Math.atan2(x, z);
      g.box(0.045, 0.035, l, { x: x / 2, y: y / 2 + 0.01, z: z / 2, ry: a }, carbon); if (g.hi) g.box(0.012, 0.012, l * 0.8, { x: x / 2, y: y / 2 + 0.035, z: z / 2, ry: a }, accent);
      rotorPod(g, x, y, z, r);
    }
    both((s) => {
      g.tube(0.04, 0.04, 0.5, 9, { x: s * (heavy ? 0.24 : 0.19), y: -0.1, z: -0.02 }, { color: 0x6e6a5a }); g.tube(0.038, 0.004, 0.1, 9, { x: s * (heavy ? 0.24 : 0.19), y: -0.1, z: -0.32 }, accent);
      if (heavy) g.tube(0.04, 0.04, 0.5, 9, { x: s * 0.35, y: -0.09, z: 0.02 }, { color: 0x6e6a5a });
      if (g.hi) { g.cyl(0.01, 0.01, 0.24, 5, { x: s * 0.13, y: -0.16, z: 0.22, rz: s * 0.4 }, alloy); g.tube(0.012, 0.012, 0.36, 5, { x: s * 0.18, y: -0.27, z: 0.16 }, alloy); g.cyl(0.01, 0.01, 0.24, 5, { x: s * 0.13, y: -0.16, z: 0.04, rz: s * 0.4 }, alloy); }
      g.box(0.03, 0.025, 0.02, { x: s * 0.09, y: 0.04, z: 0.42 }, { color: 0xff3018, glow: 1.2 });
    });
    g.tube(0.024, 0.02, 0.52, 9, { y: -0.12, z: -0.4 }, { color: 0x1a1816, heat: 1 }); g.box(0.09, 0.08, 0.26, { y: -0.11, z: -0.08 }, alloy);
    if (g.hi) { g.cyl(0.006, 0.006, 0.22, 4, { x: 0.05, y: 0.27, z: 0.3 }, carbon); g.cyl(0.02, 0.02, 0.02, 8, { x: 0.05, y: 0.38, z: 0.3 }, accent); g.box(0.06, 0.03, 0.07, { x: -0.05, y: 0.2, z: 0.26 }, alloy); }
  });
  const camera = lod2((g) => { g.sphere(0.075, {}, { color: 0x2c2a28 }); g.tube(0.04, 0.035, 0.05, 10, { z: -0.065 }, { color: 0x101418 }); g.box(0.02, 0.02, 0.01, { x: 0.02, y: 0.03, z: -0.09 }, { color: 0x5a8ea0, glow: 0.5 }); });
  return { body, camera, rotors, rotorR: r };
}
export function enemyDrone(): DroneModel {
  const rotors: [number, number, number][] = [[-0.72, 0.1, -0.5], [0.72, 0.1, -0.5], [0, 0.14, 0.85]];
  const body = lod2((g) => {
    g.prism([[-0.75, 0.0], [-0.3, 0.16], [0.5, 0.16], [0.95, 0.04], [0.4, -0.12], [-0.4, -0.1]], 0.42, {}, { color: 0x6d5236, camo: 0.6, bevel: 0.04 });
    for (const [x, y, z] of rotors) { const l = Math.hypot(x, z); g.box(0.07, 0.05, l, { x: x / 2, y: y / 2, z: z / 2, ry: Math.atan2(x, z) }, carbon); rotorPod(g, x, y, z, 0.42); }
    g.sphere(0.13, { y: -0.02, z: -0.68 }, { color: 0xff4a20, glow: 1.1, heat: 0.6 }); g.tube(0.035, 0.03, 0.7, 8, { y: -0.16, z: -0.5 }, { color: 0x1a1816, heat: 1 }); both((s) => g.box(0.5, 0.02, 0.22, { x: s * 0.42, y: 0.02, z: 0.35, ry: s * 0.4 }, { color: 0x6d5236, camo: 0.6, bevel: 0.01 }));
  });
  return { body, camera: lod2((g) => g.sphere(0.02)), rotors, rotorR: 0.42 };
}
