import type * as THREE from 'three';
import { Geo, lod2, type Paint } from './geo';

/** A part of a vehicle. `turret` parts yaw with the turret, `gun` parts also elevate and recoil. */
export interface Part { id: string; geo: [THREE.BufferGeometry, THREE.BufferGeometry]; mount: 'hull' | 'turret' | 'gun' | 'spin'; pivot: [number, number, number] }
export interface VehicleModel {
  parts: Part[];
  wheel: [THREE.BufferGeometry, THREE.BufferGeometry] | null;
  /** x, y, z, radius, travel. */
  wheels: [number, number, number, number, number][];
  exhaust: [number, number, number];
  antenna: [number, number, number] | null;
}
const SAND = 0x9c8560, DARK = 0x3a332a, STEEL = 0x4d4a44, RUBBER = 0x1c1a18, GLASS = 0x2a3638, CANVAS = 0x7d6d4c;
const body: Paint = { color: SAND, camo: 1, bevel: 0.05 };
const dark: Paint = { color: DARK, bevel: 0.02 };
const steel: Paint = { color: STEEL, bevel: 0.02 };
const lamp = (color: number): Paint => ({ color, glow: 1 });
const both = (f: (s: 1 | -1) => void): void => { f(1); f(-1); };

function roadWheel(r: number, w: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  return lod2((g) => {
    g.axle(r, w, 16, {}, { color: RUBBER, heat: 0.25 });
    both((s) => {
      g.axle(r * 0.72, 0.03, 14, { x: s * (w / 2 + 0.012) }, { color: 0x6f6148, heat: 0.2 });
      if (g.hi) {
        g.axle(r * 0.25, 0.1, 8, { x: s * (w / 2 + 0.04) }, { color: STEEL, heat: 0.3 });
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.axle(r * 0.07, 0.05, 5, { x: s * (w / 2 + 0.03), y: Math.cos(a) * r * 0.48, z: Math.sin(a) * r * 0.48 }, { color: 0x2d2822 }); }
      }
    });
  });
}
const trackLoop = (front: number, back: number, r: number, top: number): [number, number][] => {
  const p: [number, number][] = [[front + 0.75, 0], [back - 0.75, 0]];
  for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + 0.75 + (i / 4) * (Math.PI - 0.95); p.push([back - r + Math.cos(a) * r, top - r + Math.sin(a) * r]); }
  p.push([(front + back) / 2, top - 0.07]);
  for (let i = 0; i <= 4; i++) { const a = Math.PI / 2 + 0.2 + (i / 4) * (Math.PI - 0.95); p.push([front + r + Math.cos(a) * r, top - r + Math.sin(a) * r]); }
  return p;
};
function stowage(g: Geo, x: number, y: number, z: number, w: number): void {
  if (!g.hi) return;
  g.box(w, 0.28, 0.5, { x, y, z }, { color: 0x6c5f43, bevel: 0.03 });
  g.axle(0.11, w * 0.9, 8, { x, y: y + 0.2, z: z - 0.05 }, { color: CANVAS });
  g.box(0.05, 0.34, 0.54, { x: x - w * 0.25, y: y + 0.02, z }, dark); g.box(0.05, 0.34, 0.54, { x: x + w * 0.25, y: y + 0.02, z }, dark);
}

export function tankModel(): VehicleModel {
  const hull = lod2((g) => {
    g.prism([[-3.45, 0.75], [-2.2, 1.4], [2.7, 1.45], [3.35, 1.25], [3.1, 0.5], [-2.7, 0.42]], 2.2, {}, body);
    both((s) => {
      g.belt(trackLoop(-3.55, 3.45, 0.46, 1.02), 0.6, { x: s * 1.45 }, { color: 0x2b2620, heat: 0.45 });
      g.prism([[-3.6, 1.0], [-3.3, 1.18], [3.4, 1.22], [3.45, 1.05]], 0.82, { x: s * 1.46 }, body);
      for (let i = 0; i < 6; i++) g.box(0.07, 0.62, 1.06, { x: s * 1.86, y: 0.84 + (i % 2) * 0.015, z: -2.85 + i * 1.12, rz: s * 0.05 }, body);
      if (g.hi) {
        g.box(0.34, 0.2, 0.12, { x: s * 1.05, y: 1.2, z: -2.95, rx: 0.5 }, dark);
        g.box(0.24, 0.12, 0.04, { x: s * 1.05, y: 1.21, z: -3.02, rx: 0.5 }, lamp(0xffdca0));
        g.box(0.2, 0.1, 0.05, { x: s * 1.3, y: 1.1, z: 3.42 }, lamp(0xff3a1c));
        g.box(0.6, 0.26, 1.1, { x: s * 1.48, y: 1.36, z: 0.4 }, body); g.box(0.6, 0.24, 0.9, { x: s * 1.48, y: 1.35, z: 1.75 }, body);
        g.axle(0.05, 0.5, 6, { x: s * 0.7, y: 0.72, z: -3.3 }, steel);
      }
    });
    g.box(1.9, 0.12, 1.5, { y: 1.47, z: 2.3 }, { ...body, heat: 0.8 });
    if (g.hi) {
      for (let i = 0; i < 7; i++) g.box(1.7, 0.05, 0.08, { y: 1.55, z: 1.7 + i * 0.2 }, { color: 0x2c2721, heat: 1, bevel: 0.01 });
      g.box(0.9, 0.2, 0.7, { y: 1.33, z: -2.0, rx: 0.08 }, body);
      both((s) => g.box(0.26, 0.09, 0.12, { x: s * 0.24, y: 1.47, z: -2.25 }, { color: GLASS }));
      g.tube(0.035, 0.035, 2.2, 6, { x: 1.2, y: 1.5, z: 0.4 }, steel); g.box(0.12, 0.05, 1.5, { x: -1.0, y: 1.46, z: 0.8 }, { color: 0x5d4326 });
    }
    both((s) => g.tube(0.13, 0.13, 0.3, 8, { x: s * 0.6, y: 1.0, z: 3.4 }, { color: 0x211c18, heat: 1 }));
  });
  const turret = lod2((g) => {
    g.cyl(1.12, 1.12, 0.16, 18, { y: 0.02 }, dark);
    g.prism([[-1.75, 0.26], [-1.35, 0.62], [-0.3, 0.82], [1.5, 0.78], [1.7, 0.3], [1.35, 0.1], [-1.2, 0.08]], 1.5, {}, body);
    both((s) => {
      g.prism([[-1.45, 0.24], [-0.9, 0.56], [1.3, 0.62], [1.45, 0.26], [1.1, 0.12], [-1.0, 0.1]], 0.62, { x: s * 0.95, ry: s * 0.1 }, body);
      if (g.hi) {
        for (let i = 0; i < 4; i++) g.cyl(0.055, 0.055, 0.3, 7, { x: s * (1.28 + (i % 2) * 0.13), y: 0.52, z: -0.55 + Math.floor(i / 2) * 0.17, rx: -0.6, rz: -s * 0.5 }, dark);
        for (let i = 0; i < 3; i++) g.box(0.34, 0.1, 0.36, { x: s * 0.62, y: 0.71 - i * 0.075, z: -0.75 - i * 0.24, rx: 0.42 }, body);
      }
    });
    g.box(1.7, 0.42, 0.62, { y: 0.44, z: 1.86 }, { ...steel, color: 0x5d523c });
    stowage(g, 0, 0.72, 1.84, 1.5);
    g.cyl(0.36, 0.36, 0.14, 14, { x: 0.45, y: 0.86, z: 0.25 }, body); g.cyl(0.3, 0.27, 0.07, 14, { x: 0.45, y: 0.97, z: 0.25 }, body);
    if (g.hi) {
      for (let i = 0; i < 6; i++) { const a = i * 1.047; g.box(0.12, 0.09, 0.05, { x: 0.45 + Math.sin(a) * 0.33, y: 0.96, z: 0.25 + Math.cos(a) * 0.33, ry: a }, { color: GLASS }); }
      g.cyl(0.28, 0.28, 0.08, 12, { x: -0.5, y: 0.85, z: 0.35 }, body);
      g.tube(0.03, 0.03, 0.95, 6, { x: 0.45, y: 1.22, z: -0.35 }, { ...dark, heat: 0.4 }); g.box(0.11, 0.15, 0.5, { x: 0.45, y: 1.2, z: 0.2 }, dark); g.cyl(0.03, 0.03, 0.2, 5, { x: 0.45, y: 1.06, z: 0.1 }, dark);
      g.box(0.36, 0.32, 0.42, { x: -0.62, y: 0.94, z: -0.62 }, body); g.box(0.26, 0.18, 0.03, { x: -0.62, y: 0.96, z: -0.84 }, { color: 0x4a2a18, glow: 0.18 });
      g.cyl(0.1, 0.1, 0.12, 8, { x: 0.85, y: 0.8, z: 1.2 }, dark);
    }
  });
  const gun = lod2((g) => {
    g.box(0.72, 0.5, 0.6, { z: -0.05 }, body, 0.06, 0.05);
    g.tube(0.17, 0.15, 0.9, 12, { z: -0.7 }, { ...body, heat: 0.4 });
    g.tube(0.1, 0.082, 3.5, 12, { z: -2.7 }, { ...body, camo: 0.6, heat: 0.7 });
    g.tube(0.145, 0.145, 0.62, 12, { z: -2.35 }, { ...body, heat: 0.7 });
    g.tube(0.115, 0.115, 0.22, 10, { z: -4.4 }, { color: 0x27221d, heat: 1 });
  });
  const wheels: VehicleModel['wheels'] = [];
  both((s) => {
    for (let i = 0; i < 6; i++) wheels.push([s * 1.45, 0.42, -2.55 + i * 0.98, 0.33, 0.14]);
    wheels.push([s * 1.45, 0.6, -3.12, 0.28, 0], [s * 1.45, 0.6, 3.0, 0.28, 0]);
  });
  return {
    parts: [{ id: 'hull', geo: hull, mount: 'hull', pivot: [0, 0, 0] }, { id: 'turret', geo: turret, mount: 'turret', pivot: [0, 1.5, 0] }, { id: 'gun', geo: gun, mount: 'gun', pivot: [0, 0.42, -1.45] }],
    wheel: roadWheel(1, 0.42), wheels, exhaust: [0.6, 1.2, 3.6], antenna: [-0.9, 2.2, 1.3],
  };
}

export function apcModel(): VehicleModel {
  const hull = lod2((g) => {
    g.prism([[-3.5, 1.0], [-3.1, 1.45], [-1.7, 2.02], [2.9, 2.08], [3.35, 1.85], [3.3, 0.8], [2.9, 0.6], [-2.9, 0.62]], 2.0, {}, body);
    both((s) => {
      g.prism([[-3.2, 1.08], [-1.6, 1.72], [3.1, 1.8], [3.2, 1.12]], 0.5, { x: s * 1.2 }, body);
      if (g.hi) {
        for (let i = 0; i < 4; i++) { g.cyl(0.05, 0.05, 0.5, 6, { x: s * 1.02, y: 0.82, z: -2.35 + i * 1.5, rz: s * 0.5 }, { color: 0x8a6a30 }); g.box(0.5, 0.06, 0.12, { x: s * 0.95, y: 0.58, z: -2.35 + i * 1.5, rz: -s * 0.2 }, steel); }
        for (let i = 0; i < 3; i++) g.box(0.06, 0.4, 0.95, { x: s * 1.47, y: 1.42, z: -0.7 + i * 1.12, rz: s * 0.06 }, body);
        g.box(0.26, 0.16, 0.05, { x: s * 0.95, y: 1.24, z: -3.32, rx: 0.8 }, lamp(0xffdca0)); g.box(0.16, 0.12, 0.05, { x: s * 1.15, y: 1.65, z: 3.36 }, lamp(0xff3a1c));
        g.box(0.12, 0.2, 0.1, { x: s * 1.35, y: 1.95, z: -1.75 }, dark); g.box(0.42, 0.18, 0.04, { x: s * 0.42, y: 1.74, z: -2.42, rx: 0.96 }, { color: GLASS });
        g.axle(0.18, 0.8, 9, { x: s * 0.9, y: 2.2, z: 2.35 }, { color: CANVAS });
      }
    });
    g.box(1.3, 0.1, 1.0, { x: 0, y: 2.05, z: -1.15, rx: 0.02 }, { ...body, heat: 0.75 });
    if (g.hi) {
      for (let i = 0; i < 5; i++) g.box(1.1, 0.04, 0.07, { y: 2.12, z: -1.5 + i * 0.17 }, { color: 0x2c2721, heat: 0.95, bevel: 0.01 });
      both((s) => g.box(0.62, 0.05, 0.85, { x: s * 0.42, y: 2.1, z: 2.0 }, body));
      g.box(1.3, 1.05, 0.08, { y: 1.3, z: 3.36, rx: -0.04 }, body); g.box(0.1, 0.1, 0.12, { x: 0.45, y: 1.3, z: 3.42 }, dark);
      stowage(g, 0, 2.2, 2.85, 1.4);
    }
    g.tube(0.1, 0.1, 1.2, 8, { x: 1.36, y: 1.9, z: 0.6 }, { color: 0x2a221c, heat: 1 });
  });
  const turret = lod2((g) => {
    g.cyl(0.62, 0.62, 0.12, 16, { y: 0.02 }, dark);
    g.prism([[-0.85, 0.14], [-0.6, 0.46], [0.45, 0.52], [0.75, 0.3], [0.7, 0.08], [-0.7, 0.06]], 0.95, {}, body);
    if (g.hi) {
      g.box(0.24, 0.26, 0.3, { x: 0.36, y: 0.62, z: -0.1 }, body); g.box(0.17, 0.14, 0.02, { x: 0.36, y: 0.63, z: -0.26 }, { color: 0x4a2a18, glow: 0.2 });
      g.box(0.3, 0.26, 0.5, { x: -0.6, y: 0.34, z: 0.05 }, { color: 0x5b533a }); g.cyl(0.2, 0.2, 0.06, 10, { x: -0.18, y: 0.53, z: 0.2 }, body);
      both((s) => { for (let i = 0; i < 3; i++) g.cyl(0.045, 0.045, 0.22, 6, { x: s * 0.55, y: 0.42, z: 0.35 + i * 0.12, rz: -s * 0.8 }, dark); });
    }
  });
  const gun = lod2((g) => {
    g.box(0.34, 0.26, 0.5, { z: -0.05 }, body); g.tube(0.055, 0.045, 1.5, 9, { z: -0.95 }, { color: 0x2f2a24, heat: 0.95 }); g.tube(0.075, 0.075, 0.2, 8, { z: -1.65 }, { color: 0x221e1a, heat: 1 }); g.tube(0.03, 0.03, 0.8, 6, { x: 0.14, z: -0.55 }, { color: 0x2f2a24, heat: 0.6 });
  });
  const wheels: VehicleModel['wheels'] = [];
  both((s) => { for (let i = 0; i < 4; i++) wheels.push([s * 1.26, 0.55, -2.35 + i * 1.5, 0.55, 0.25]); });
  return {
    parts: [{ id: 'hull', geo: hull, mount: 'hull', pivot: [0, 0, 0] }, { id: 'turret', geo: turret, mount: 'turret', pivot: [0, 2.12, 0.35] }, { id: 'gun', geo: gun, mount: 'gun', pivot: [0, 0.32, -0.75] }],
    wheel: roadWheel(1, 0.36 / 0.55), wheels, exhaust: [1.4, 1.95, 1.3], antenna: [-1.0, 2.05, 2.6],
  };
}

export function aaModel(): VehicleModel {
  const hull = lod2((g) => {
    g.prism([[-3.3, 0.8], [-2.6, 1.36], [2.9, 1.42], [3.2, 1.2], [3.0, 0.5], [-2.6, 0.45]], 2.1, {}, body);
    both((s) => {
      g.belt(trackLoop(-3.35, 3.3, 0.44, 0.98), 0.52, { x: s * 1.38 }, { color: 0x2b2620, heat: 0.45 });
      g.prism([[-3.35, 1.0], [-3.1, 1.16], [3.2, 1.2], [3.25, 1.04]], 0.7, { x: s * 1.4 }, body);
      if (g.hi) {
        for (let i = 0; i < 4; i++) g.box(0.6, 0.26, 0.9, { x: s * 1.42, y: 1.32, z: -1.6 + i * 1.15 }, body);
        g.box(0.24, 0.13, 0.05, { x: s * 0.9, y: 1.12, z: -2.98, rx: 0.7 }, lamp(0xffdca0));
      }
    });
    g.box(1.7, 0.1, 1.1, { y: 1.44, z: 2.3 }, { ...body, heat: 0.8 });
    if (g.hi) for (let i = 0; i < 5; i++) g.box(1.5, 0.05, 0.08, { y: 1.52, z: 1.9 + i * 0.2 }, { color: 0x2c2721, heat: 1, bevel: 0.01 });
  });
  const turret = lod2((g) => {
    g.cyl(1.05, 1.05, 0.14, 18, { y: 0.02 }, dark);
    g.prism([[-1.25, 0.1], [-1.0, 1.0], [-0.55, 1.35], [1.25, 1.38], [1.45, 0.9], [1.4, 0.1]], 1.3, {}, body);
    both((s) => {
      g.cyl(0.34, 0.34, 0.34, 14, { x: s * 0.82, y: 0.82, z: -0.25, rz: Math.PI / 2 }, steel);
      // Missile canisters ride behind the guns.
      g.box(0.46, 0.46, 1.7, { x: s * 1.06, y: 1.42, z: 0.55, rx: 0.16 }, body);
      if (g.hi) {
        for (const [dx, dy] of [[-0.11, 0.11], [0.11, 0.11], [-0.11, -0.11], [0.11, -0.11]] as const) g.tube(0.085, 0.085, 0.06, 9, { x: s * 1.06 + dx, y: 1.42 + dy + 0.14, z: -0.3, rx: 0.16 }, { color: 0x7a3420 });
        g.box(0.36, 0.5, 0.9, { x: s * 0.9, y: 0.42, z: 0.35 }, { color: 0x6a6047 });
        for (let i = 0; i < 3; i++) g.box(0.04, 0.05, 0.5, { x: s * 0.66, y: 0.3 + i * 0.3, z: 0.9 }, dark);
      }
    });
    // Fixed tracking dish on the front plate.
    g.cyl(0.46, 0.3, 0.14, 16, { y: 1.12, z: -1.12, rx: -Math.PI / 2 + 0.35 }, { color: 0xb8a988 }); g.cyl(0.04, 0.04, 0.3, 6, { y: 1.18, z: -1.3, rx: -Math.PI / 2 + 0.35 }, dark);
    if (g.hi) { g.cyl(0.26, 0.26, 0.08, 12, { x: 0.3, y: 1.4, z: 0.2 }, body); g.box(0.3, 0.2, 0.2, { x: -0.35, y: 1.45, z: -0.2 }, { color: GLASS }); }
    g.cyl(0.09, 0.12, 0.55, 8, { y: 1.62, z: 0.95 }, steel);
  });
  const gun = lod2((g) => both((s) => {
    g.box(0.3, 0.34, 1.1, { x: s * 0.95, z: -0.05 }, body); g.tube(0.075, 0.06, 2.3, 9, { x: s * 0.95, z: -1.6 }, { color: 0x2f2a24, heat: 1 }); g.tube(0.1, 0.1, 0.3, 9, { x: s * 0.95, z: -2.65 }, { color: 0x211d19, heat: 1 });
    if (g.hi) { g.tube(0.095, 0.095, 0.9, 9, { x: s * 0.95, z: -0.95 }, { color: 0x4a4338, heat: 0.8 }); }
  }));
  const radar = lod2((g) => {
    g.box(0.18, 0.2, 0.18, { y: 0.05 }, steel);
    g.sheet(8, 4, (u, w) => { const a = (u - 0.5) * 1.5; return [Math.sin(a) * 1.25, 0.2 + w * 0.72, -Math.cos(a) * 0.9 + 0.75 + (w - 0.5) ** 2 * 0.4]; }, {}, { color: 0xa39370 });
    if (g.hi) { for (let i = 0; i < 4; i++) g.box(2.0, 0.04, 0.05, { y: 0.28 + i * 0.2, z: 0.02 }, steel); g.box(0.1, 0.1, 0.5, { y: 0.52, z: -0.3 }, dark); }
  });
  const wheels: VehicleModel['wheels'] = [];
  both((s) => { for (let i = 0; i < 6; i++) wheels.push([s * 1.38, 0.4, -2.35 + i * 0.93, 0.31, 0.14]); wheels.push([s * 1.38, 0.58, -2.95, 0.26, 0], [s * 1.38, 0.58, 2.88, 0.26, 0]); });
  return {
    parts: [{ id: 'hull', geo: hull, mount: 'hull', pivot: [0, 0, 0] }, { id: 'turret', geo: turret, mount: 'turret', pivot: [0, 1.48, -0.1] }, { id: 'gun', geo: gun, mount: 'gun', pivot: [0, 0.82, -0.25] }, { id: 'radar', geo: radar, mount: 'spin', pivot: [0, 1.88, 0.95] }],
    wheel: roadWheel(1, 0.4), wheels, exhaust: [1.0, 1.5, 3.2], antenna: [0.8, 2.0, 2.6],
  };
}

export function truckModel(): VehicleModel {
  const hull = lod2((g) => {
    g.box(1.0, 0.24, 6.6, { y: 0.78, z: 0.1 }, dark);
    g.prism([[-3.45, 0.75], [-3.4, 1.5], [-3.1, 1.62], [-2.65, 2.45], [-1.5, 2.5], [-1.45, 0.75]], 2.2, {}, body);
    g.box(1.8, 0.62, 0.04, { y: 2.02, z: -2.93, rx: 0.5 }, { color: GLASS });
    both((s) => {
      g.box(0.04, 0.55, 0.75, { x: s * 1.11, y: 2.02, z: -2.05 }, { color: GLASS });
      if (g.hi) {
        g.box(0.08, 0.36, 0.2, { x: s * 1.28, y: 2.1, z: -2.75 }, dark); g.box(0.26, 0.2, 0.05, { x: s * 0.8, y: 1.12, z: -3.47 }, lamp(0xffdca0)); g.box(0.18, 0.14, 0.05, { x: s * 0.95, y: 0.95, z: 3.42 }, lamp(0xff3a1c));
        g.box(0.4, 0.5, 0.95, { x: s * 0.95, y: 0.68, z: -0.55 }, { color: 0x5a5038 }); g.box(0.62, 0.08, 1.5, { x: s * 0.86, y: 1.28, z: -2.55 }, dark); g.box(0.62, 0.08, 2.4, { x: s * 0.86, y: 1.22, z: 1.9 }, dark);
      }
    });
    g.box(2.3, 0.26, 0.2, { y: 0.72, z: -3.52 }, steel);
    if (g.hi) for (let i = 0; i < 5; i++) g.box(1.0, 0.05, 0.05, { y: 1.02 + i * 0.09, z: -3.44 }, { color: 0x2c2721, heat: 0.9 });
    g.box(2.3, 0.14, 4.6, { y: 1.12, z: 1.2 }, { color: 0x5d4a30 }); both((s) => g.box(0.08, 0.5, 4.6, { x: s * 1.14, y: 1.4, z: 1.2 }, body));
    if (g.hi) for (let i = 0; i < 6; i++) g.box(0.62, 0.5, 0.7, { x: i % 2 ? 0.4 : -0.4, y: 1.45, z: 2.6 - Math.floor(i / 2) * 0.9 }, { color: 0x5b5a35, bevel: 0.03 });
    // Canvas tilt over hoops.
    g.sheet(12, 6, (u, w) => { const a = Math.PI * u; const sag = Math.sin(w * Math.PI * 3) ** 2 * 0.05; return [Math.cos(a) * 1.2, 1.62 + Math.min(1, Math.sin(a) * 1.35) * (1.12 - sag), -1.1 + w * 4.55]; }, {}, { color: CANVAS, camo: 0.7 }, (u) => 0.05 * Math.sin(u * Math.PI));
    g.cyl(0.07, 0.07, 1.2, 7, { x: 1.0, y: 2.0, z: -1.25 }, { color: 0x2a221c, heat: 1 });
  });
  const wheels: VehicleModel['wheels'] = [];
  both((s) => { for (const z of [-2.5, 1.3, 2.55]) wheels.push([s * 1.0, 0.56, z, 0.56, 0.18]); });
  return { parts: [{ id: 'hull', geo: hull, mount: 'hull', pivot: [0, 0, 0] }], wheel: roadWheel(1, 0.38 / 0.56), wheels, exhaust: [1.0, 2.6, -1.25], antenna: [-0.95, 2.5, -1.7] };
}
