import type * as THREE from 'three';
import { lod2, type Paint } from './geo';
import type { VehicleModel } from './vehicles';

const both = (f: (s: 1 | -1) => void): void => { f(1); f(-1); };
const plate: Paint = { color: 0x7d6a4c, camo: 0.85, bevel: 0.12 };
const dark: Paint = { color: 0x35302a, bevel: 0.05 };
const steel: Paint = { color: 0x55504a, bevel: 0.05 };

/** The final boss: a land platform the size of a building, on four track units. */
export function bossModel(): VehicleModel {
  const hull = lod2((g) => {
    g.prism([[-10.2, 1.9], [-8.6, 3.9], [-3.5, 4.8], [8.8, 5.0], [10.4, 3.6], [9.8, 1.5], [-9.4, 1.4]], 8.6, {}, plate);
    both((s) => {
      g.prism([[-9.6, 2.0], [-7.6, 3.5], [8.6, 3.9], [9.8, 2.2]], 2.4, { x: s * 5.1 }, plate);
      for (const z of [-5.4, 5.2]) {
        const p: [number, number][] = [[-3.0, 0], [3.0, 0], [4.1, 0.6], [4.2, 1.6], [3.6, 2.2], [-3.6, 2.2], [-4.2, 1.6], [-4.1, 0.6]];
        g.belt(p.map(([a, b]) => [a + z, b]), 2.3, { x: s * 5.0 }, { color: 0x2b2620, heat: 0.5 }, 0.2);
        for (let i = 0; i < 4; i++) g.axle(0.75, 2.1, 12, { x: s * 5.0, y: 0.82, z: z - 2.7 + i * 1.8 }, { color: 0x4b4335, heat: 0.4 });
      }
      for (let i = 0; i < 7; i++) g.box(0.18, 1.15, 2.5, { x: s * 6.35, y: 2.75, z: -7.8 + i * 2.62, rz: s * 0.06 }, plate);
      if (g.hi) {
        for (let i = 0; i < 6; i++) g.box(0.1, 0.06, 1.9, { x: s * 6.5, y: 3.5, z: -7.4 + i * 2.7 }, steel);
        for (let i = 0; i < 3; i++) g.box(1.7, 0.7, 1.5, { x: s * 5.0, y: 4.0, z: -1.6 + i * 1.9 }, plate);
        g.box(0.9, 0.45, 0.2, { x: s * 3.0, y: 2.9, z: -9.7, rx: 0.7 }, { color: 0xffd9a0, glow: 1 }); g.box(0.5, 0.35, 0.2, { x: s * 3.4, y: 3.2, z: 10.1 }, { color: 0xff3a1c, glow: 1 });
        for (let i = 0; i < 8; i++) g.box(0.4, 0.05, 0.06, { x: s * 3.6, y: 1.9 + i * 0.36, z: 10.25 - i * 0.05 }, steel);
      }
      g.cyl(0.38, 0.42, 1.8, 12, { x: s * 1.6, y: 5.7, z: 9.0 }, { color: 0x241d18, heat: 1 });
    });
    // Reactor-like engine deck between the exchangers, the "core" of phase three.
    g.box(3.4, 0.8, 4.2, { y: 5.2, z: 6.4 }, { color: 0x3a2c20, heat: 1, bevel: 0.1 });
    for (let i = 0; i < 6; i++) g.box(3.0, 0.14, 0.24, { y: 5.66, z: 4.8 + i * 0.62 }, { color: 0xff6a20, glow: 0.5, heat: 1 });
    // Bridge with a slit window.
    g.prism([[-2.6, 4.7], [-1.9, 6.6], [1.9, 6.8], [2.3, 4.8]], 3.4, { z: 1.6 }, plate); g.box(2.8, 0.3, 0.1, { y: 6.0, z: -0.62, rx: 0.35 }, { color: 0xffa040, glow: 0.7 });
    if (g.hi) {
      g.cyl(0.06, 0.09, 3.2, 6, { x: 1.2, y: 8.3, z: 2.6 }, steel); g.cyl(0.5, 0.5, 0.3, 12, { x: -0.9, y: 7.0, z: 2.4 }, steel);
      for (let i = 0; i < 9; i++) both((s) => g.cyl(0.03, 0.03, 0.7, 5, { x: s * 4.0, y: 5.3, z: -2.6 + i * 1.3 }, steel)); both((s) => g.tube(0.03, 0.03, 10.4, 5, { x: s * 4.0, y: 5.62, z: 2.6 }, steel));
      for (const [x, z] of [[-2.2, -2.2], [2.4, -2.6], [-2.8, 0.2]] as const) g.box(1.1, 0.5, 0.9, { x, y: 5.1, z }, { color: 0x5b5438, bevel: 0.05 });
    }
  });
  const turret = lod2((g) => {
    g.cyl(2.3, 2.3, 0.4, 22, { y: 0.1 }, dark);
    g.prism([[-3.0, 0.4], [-2.3, 1.7], [1.8, 1.9], [2.9, 1.2], [2.6, 0.3]], 3.4, {}, plate); both((s) => g.box(0.7, 1.0, 3.2, { x: s * 1.95, y: 0.95, z: 0.2 }, plate));
    if (g.hi) { g.cyl(0.55, 0.55, 0.25, 12, { x: 0.9, y: 1.95, z: 0.4 }, plate); both((s) => { for (let i = 0; i < 4; i++) g.cyl(0.12, 0.12, 0.6, 8, { x: s * 2.45, y: 1.2, z: -0.8 + i * 0.4, rz: -s * 0.8 }, dark); }); }
  });
  const gun = lod2((g) => {
    g.box(1.9, 0.95, 1.0, {}, plate);
    both((s) => { g.tube(0.24, 0.2, 5.4, 14, { x: s * 0.5, z: -3.1 }, { color: 0x4a4034, heat: 0.9 }); g.tube(0.33, 0.33, 0.7, 14, { x: s * 0.5, z: -5.8 }, { color: 0x241f1a, heat: 1 }); g.tube(0.32, 0.32, 1.2, 14, { x: s * 0.5, z: -1.6 }, plate); });
  });
  return {
    parts: [{ id: 'hull', geo: hull, mount: 'hull', pivot: [0, 0, 0] }, { id: 'turret', geo: turret, mount: 'turret', pivot: [0, 4.9, -4.2] }, { id: 'gun', geo: gun, mount: 'gun', pivot: [0, 1.15, -2.7] }],
    wheel: null, wheels: [], exhaust: [1.6, 6.8, 9.0], antenna: null,
  };
}
/** Weak points: front gun pods and rear heat exchangers. */
export const podModels = (): Record<'gunpod' | 'vent' | 'ventdoor', [THREE.BufferGeometry, THREE.BufferGeometry]> => ({
  gunpod: lod2((g) => {
    g.box(2.6, 2.3, 2.8, { y: 1.5 }, { color: 0x6d5a40, camo: 0.5, bevel: 0.15 }, 0.25, 0.3); g.sphere(0.95, { y: 1.7, z: -1.2 }, { color: 0x3a2d22, heat: 0.7 });
    both((s) => g.tube(0.14, 0.12, 2.2, 10, { x: s * 0.35, y: 1.7, z: -2.6 }, { color: 0x241f1a, heat: 1 })); g.box(1.9, 0.16, 0.12, { y: 2.45, z: -1.28 }, { color: 0xff7a2a, glow: 0.9, heat: 0.8 });
  }),
  vent: lod2((g) => {
    g.box(2.9, 2.0, 2.6, { y: 1.3 }, { color: 0x54442f, bevel: 0.12 }); g.box(2.3, 1.4, 2.8, { y: 1.35 }, { color: 0xff5a18, glow: 0.8, heat: 1, bevel: 0.05 });
    if (g.hi) for (let i = 0; i < 5; i++) g.box(2.4, 0.09, 2.95, { y: 0.8 + i * 0.28 }, { color: 0x2a221b, heat: 0.9, bevel: 0.02 });
  }),
  ventdoor: lod2((g) => { g.box(2.7, 1.8, 0.26, { y: 0 }, { color: 0x7d6a4c, camo: 0.6, bevel: 0.08 }); if (g.hi) both((s) => g.box(0.25, 1.5, 0.12, { x: s * 0.8, z: 0.16 }, steel)); }),
});
