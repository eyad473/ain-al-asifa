import type * as THREE from 'three';
import type { PropKind } from '../world/props';
import { lod2, type Geo, type Paint } from './geo';

type Pair = [THREE.BufferGeometry, THREE.BufferGeometry];
const both = (f: (s: 1 | -1) => void): void => { f(1); f(-1); };
const CONC: Paint = { color: 0xa59880, bevel: 0.06 }, METAL: Paint = { color: 0x7c7260, bevel: 0.04 }, DARK: Paint = { color: 0x37312a, bevel: 0.03 };
const TAN: Paint = { color: 0x96805a, camo: 0.35, bevel: 0.05 }, BAG: Paint = { color: 0x9c8663, bevel: 0.09 }, CANVAS: Paint = { color: 0x85734f, camo: 0.45 };
const lamp: Paint = { color: 0xffd9a0, glow: 1 };

function arc(g: Geo, r: number, h: number, z0: number, z1: number, p: Paint, seg = 16): void {
  g.sheet(seg, 6, (u, v) => { const a = Math.PI * u; return [Math.cos(a) * r, Math.sin(a) * h + Math.abs(Math.sin(u * Math.PI * 48)) * 0.02, z0 + v * (z1 - z0)]; }, {}, p);
}
const bags = (g: Geo, n: number, rows: number, bend: number): void => {
  for (let r = 0; r < rows; r++) for (let i = 0; i < n - (r % 2); i++) {
    const t = (i + (r % 2) * 0.5) / (n - 1) - 0.5, a = t * bend;
    g.box(0.62, 0.26, 0.42, { x: t * 4.2, y: 0.13 + r * 0.235, z: (1 - Math.cos(a * 2)) * 1.1, ry: -a + ((i * 7 + r * 3) % 5 - 2) * 0.03, rz: ((i * 5 + r) % 3 - 1) * 0.03 }, BAG);
  }
};

export const BUILDINGS: Record<PropKind, () => Pair> = {
  hangar: () => lod2((g) => {
    arc(g, 13, 9.8, -16, 16, { color: 0x8c8069, camo: 0 }, 26);
    for (let i = 0; i <= 5; i++) g.sheet(18, 1, (u, v) => { const a = Math.PI * u; return [Math.cos(a) * 13.12, Math.sin(a) * 9.93, -15.6 + i * 6.2 + v * 0.5]; }, {}, METAL);
    g.sheet(16, 5, (u, v) => { const a = Math.PI * u; return [Math.cos(a) * 12.9 * v, Math.sin(a) * 9.75 * v, -15.7]; }, {}, { color: 0x776c56 });
    // Open south side: frame, half-drawn doors and a lit interior.
    both((s) => { g.box(5.2, 7.4, 0.3, { x: s * 9.0, y: 3.7, z: 15.9 }, { color: 0x81755d, bevel: 0.05 }); if (g.hi) for (let i = 0; i < 5; i++) g.box(0.12, 7.2, 0.14, { x: s * (6.9 + i * 1.05), y: 3.7, z: 16.1 }, METAL); g.box(1.4, 0.5, 33, { x: s * 13.1, y: 0.25 }, CONC); });
    g.box(14, 1.5, 0.3, { y: 8.2, z: 15.8 }, METAL); if (g.hi) { g.box(3, 0.2, 0.2, { y: 7.3, z: 15.6 }, lamp); for (let i = 0; i < 6; i++) g.box(1.2, 0.95, 1.2, { x: -8 + i * 1.5, y: 0.5, z: -8 + (i % 2) * 2 }, { color: 0x6d5c3c, bevel: 0.05 }); both((s) => g.box(0.4, 0.18, 0.3, { x: s * 5, y: 7.6, z: 16.2 }, lamp)); }
  }),
  bunker: () => lod2((g) => {
    g.box(12, 3.0, 9, { y: 1.5 }, { ...CONC, bevel: 0.35 }, 0.9, 0.8); g.box(10.6, 0.6, 7.6, { y: 3.2 }, { ...CONC, color: 0x988a70, bevel: 0.2 }, 0.3, 0.3);
    g.box(6.5, 0.5, 0.5, { y: 1.95, z: -4.0 }, { color: 0x15120f }); g.box(7.1, 0.22, 0.7, { y: 2.36, z: -4.15 }, CONC); g.box(1.7, 2.1, 0.3, { x: 2.5, y: 1.05, z: 4.25 }, { color: 0x4e4636, bevel: 0.05 });
    if (g.hi) { g.cyl(0.35, 0.35, 0.9, 10, { x: -3, y: 3.8, z: 1.4 }, METAL); g.cyl(0.5, 0.35, 0.2, 10, { x: -3, y: 4.3, z: 1.4 }, METAL); g.box(1.4, 0.7, 1.1, { x: 1.8, y: 3.8, z: 1.5 }, METAL); g.box(0.5, 0.15, 0.2, { x: 2.5, y: 2.4, z: 4.3 }, lamp); }
    for (let i = 0; i < 6; i++) g.box(1.2, 0.35, 0.6, { x: -3.6 + i * 1.42, y: 3.62, z: -3.1 }, BAG);
  }),
  tower: () => lod2((g) => {
    both((s) => both((t) => { g.box(0.2, 8.4, 0.2, { x: s * 1.55, y: 4.2, z: t * 1.55, rx: -t * 0.035, rz: s * 0.035 }, METAL); }));
    if (g.hi) for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; g.box(4.1, 0.08, 0.08, { x: Math.sin(a) * 1.62, y: 1.7 + i * 2.6, z: Math.cos(a) * 1.62, ry: a, rz: 0.68 }, METAL); g.box(3.2, 0.09, 0.09, { x: Math.sin(a) * 1.6, y: 0.5 + i * 2.6, z: Math.cos(a) * 1.6, ry: a }, METAL); }
    g.box(4.2, 0.2, 4.2, { y: 8.5 }, { color: 0x6a5536, bevel: 0.03 });
    for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; g.box(4.1, 1.1, 0.12, { x: Math.sin(a) * 2.0, y: 9.1, z: Math.cos(a) * 2.0, ry: a }, TAN); }
    both((s) => both((t) => g.box(0.14, 2.6, 0.14, { x: s * 1.9, y: 9.9, z: t * 1.9 }, METAL)));
    g.box(4.9, 0.14, 4.9, { y: 11.3 }, { color: 0x6f624a, bevel: 0.03 }); g.box(4.0, 0.4, 4.0, { y: 11.5 }, { color: 0x6f624a }, 1.6, 1.6);
    if (g.hi) { g.cyl(0.32, 0.4, 0.4, 12, { x: 0, y: 10.3, z: -2.1, rx: 1.3 }, DARK); g.cyl(0.3, 0.3, 0.05, 12, { y: 10.25, z: -2.32, rx: 1.3 }, { color: 0xffe2b0, glow: 1.4 }); for (let i = 0; i < 14; i++) g.box(0.5, 0.05, 0.05, { x: 0.9, y: 0.6 + i * 0.58, z: 1.75 }, METAL); }
  }),
  container: () => lod2((g) => {
    g.box(2.44, 2.6, 6.06, { y: 1.3 }, { color: 0x8a5a3a, bevel: 0.04 });
    if (g.hi) { both((s) => { for (let i = 0; i < 13; i++) g.box(0.07, 2.2, 0.2, { x: s * 1.23, y: 1.3, z: -2.7 + i * 0.45 }, { color: 0x80532f, bevel: 0.02 }); for (const z of [-1, 1]) g.box(0.16, 2.62, 0.16, { x: s * 1.17, y: 1.3, z: z * 2.97 }, { color: 0x6e452a, bevel: 0.02 }); g.cyl(0.03, 0.03, 2.3, 6, { x: s * 0.35, y: 1.3, z: 3.08 }, METAL); }); g.box(0.03, 2.4, 0.04, { y: 1.3, z: 3.04 }, DARK); }
  }),
  tent: () => lod2((g) => {
    g.sheet(10, 6, (u, v) => { const x = (u - 0.5) * 6, a = Math.abs(u - 0.5) * 2, sag = Math.sin(v * Math.PI * 3) ** 2 * 0.1; return [x, a > 0.72 ? 1.55 * (1 - (a - 0.72) / 0.28) : 1.55 + (0.72 - a) * 2.55 - sag, -5 + v * 10]; }, {}, CANVAS, (u) => 0.1 * Math.sin(u * Math.PI));
    for (const z of [-4.95, 4.95]) g.sheet(6, 3, (u, v) => { const x = (u - 0.5) * 5.9, a = Math.abs(u - 0.5) * 2; return [x, v * (a > 0.72 ? 1.5 * (1 - (a - 0.72) / 0.28) : 1.5 + (0.72 - a) * 2.5), z]; }, {}, { ...CANVAS, color: 0x7b6a48 }, () => 0.03);
    if (g.hi) { g.box(1.3, 1.9, 0.1, { y: 0.95, z: 5.0 }, { color: 0x2a231a }); both((s) => { for (const z of [-4.5, 0, 4.5]) { g.cyl(0.015, 0.015, 2.1, 4, { x: s * 3.35, y: 0.75, z, rz: s * 0.62 }, DARK); g.box(0.08, 0.25, 0.08, { x: s * 3.95, y: 0.1, z }, DARK); } }); g.cyl(0.05, 0.05, 0.6, 6, { y: 3.55, z: -4.9 }, DARK); }
  }),
  barrier: () => lod2((g) => { g.box(6.0, 3.0, 0.42, { y: 1.5 }, { ...CONC, bevel: 0.07 }, 0, 0.06); g.box(6.1, 0.5, 1.2, { y: 0.25 }, { ...CONC, color: 0x978a72 }, 0, 0.3); if (g.hi) { both((s) => g.box(0.12, 2.9, 0.5, { x: s * 1.5, y: 1.5 }, { ...CONC, color: 0x8c806a })); for (let i = 0; i < 5; i++) g.cyl(0.02, 0.02, 0.5, 4, { x: -2.6 + i * 1.3, y: 3.2, rx: 0.5 }, DARK); for (let k = 0; k < 3; k++) g.axle(0.012, 6, 4, { y: 3.12 + k * 0.11, z: 0.07 + k * 0.06 }, DARK); } }),
  sandbags: () => lod2((g) => bags(g, 8, 5, 0.9)),
  pole: () => lod2((g) => { g.cyl(0.13, 0.08, 9, 8, { y: 4.5 }, METAL); g.box(1.9, 0.1, 0.12, { x: 0.85, y: 8.9 }, METAL); g.box(0.75, 0.14, 0.3, { x: 1.6, y: 8.82 }, DARK); g.box(0.6, 0.06, 0.22, { x: 1.6, y: 8.73 }, { color: 0xffdca8, glow: 1.6 }); g.box(0.5, 0.5, 0.5, { y: 0.25 }, CONC); }),
  berm: () => lod2((g) => { g.sheet(12, 7, (u, v) => { const x = (u - 0.5) * 11, z = (v - 0.5) * 5, e = Math.sin(u * Math.PI) ** 0.45, h = Math.max(0, Math.cos((z / 5) * Math.PI)) ** 0.9; return [x, 2.3 * h * e * (0.92 + 0.08 * Math.sin(u * 17)) - 0.12, z]; }, {}, { color: 0x9b7a50 }); bags(g, 6, 1, 0); }),
  crate: () => lod2((g) => { g.box(2.1, 1.05, 1.3, { y: 0.55, z: 0.35 }, { color: 0x6b5835, bevel: 0.05 }); g.box(1.5, 0.75, 1.1, { x: 0.15, y: 1.45, z: 0.3, ry: 0.2 }, { color: 0x5f5a38, bevel: 0.05 }); g.box(1.2, 0.8, 0.8, { x: -0.3, y: 0.4, z: -0.75, ry: -0.12 }, { color: 0x6b5835, bevel: 0.05 }); if (g.hi) { both((s) => g.box(0.09, 1.1, 1.36, { x: s * 0.7, y: 0.55, z: 0.35 }, DARK)); g.box(0.5, 0.2, 0.02, { x: 0, y: 0.6, z: 1.01 }, { color: 0xc9a25a }); } }),
  net: () => lod2((g) => {
    g.sheet(14, 14, (u, v) => { const x = (u - 0.5) * 11, z = (v - 0.5) * 11, r = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2; return [x, 4.1 - r * r * 1.15 - r ** 6 * 1.7 + Math.sin(u * 11) * Math.cos(v * 9) * 0.22, z]; }, {}, { color: 0x857049, camo: 1 }, (u, v) => 0.12 * (0.4 + Math.abs(u - 0.5) + Math.abs(v - 0.5)));
    both((s) => both((t) => g.cyl(0.05, 0.05, 3.2, 6, { x: s * 3.9, y: 1.6, z: t * 3.9, rz: -s * 0.1 }, DARK))); g.cyl(0.05, 0.05, 4, 6, { y: 2 }, DARK);
  }),
  gate: () => lod2((g) => { g.box(2.2, 4.6, 2.2, { y: 2.3 }, { ...CONC, bevel: 0.12 }); g.box(2.5, 0.35, 2.5, { y: 4.75 }, { ...CONC, color: 0x8c806a }); g.box(2.24, 0.5, 2.24, { y: 1.2 }, { color: 0xa8662c }); if (g.hi) { g.cyl(0.18, 0.18, 0.3, 8, { y: 5.08 }, { color: 0xff7a2a, glow: 1.3 }); for (let i = 0; i < 4; i++) { const a = i * 1.571; g.box(0.5, 0.52, 0.03, { x: Math.sin(a) * 1.13, y: 1.2, z: Math.cos(a) * 1.13, ry: a, rz: 0 }, { color: 0x3a2c1e }); } } }),
  mast: () => lod2((g) => {
    const w = (y: number): number => 0.62 - y * 0.026;
    for (let k = 0; k < 3; k++) { const a = k * 2.094; for (let i = 0; i < 6; i++) { const y = i * 3; g.cyl(0.05, 0.05, 3.02, 5, { x: Math.cos(a) * (w(y) + w(y + 3)) * 0.5, y: y + 1.5, z: Math.sin(a) * (w(y) + w(y + 3)) * 0.5, rz: 0.026 * Math.cos(a), rx: -0.026 * Math.sin(a) }, { color: i % 2 ? 0xa35a34 : 0xb9ab90 }); } }
    if (g.hi) for (let i = 0; i < 12; i++) for (let k = 0; k < 3; k++) { const a = k * 2.094 + 1.047, y = i * 1.5 + 0.5, r = w(y) * 0.5; g.box(w(y) * 1.73, 0.035, 0.035, { x: Math.cos(a) * r, y, z: Math.sin(a) * r, ry: -a + Math.PI / 2, rz: i % 2 ? 0.55 : -0.55 }, METAL); }
    g.cyl(0.5, 0.42, 0.25, 14, { x: 0.5, y: 15, rz: -Math.PI / 2 }, { color: 0xc4b89e }); g.cyl(0.36, 0.3, 0.2, 14, { x: -0.3, y: 13.2, z: 0.3, rz: Math.PI / 2 }, { color: 0xc4b89e }); g.cyl(0.03, 0.02, 2.4, 5, { y: 19 }, METAL); g.sphere(0.14, { y: 18.1 }, { color: 0xff3a1c, glow: 1.4 });
  }),
  barracks: () => lod2((g) => {
    g.box(8.4, 3.0, 18, { y: 1.5 }, { color: 0xa08c69, bevel: 0.06 }); g.prism([[-9.4, 0], [9.4, 0], [9.4, 0.16], [-9.4, 0.16]], 4.7, { x: 2.15, y: 3.62, rz: -0.27 }, { color: 0x6f5d47 }); g.prism([[-9.4, 0], [9.4, 0], [9.4, 0.16], [-9.4, 0.16]], 4.7, { x: -2.15, y: 3.62, rz: 0.27 }, { color: 0x6f5d47 }); both((s) => g.prism([[0, 0], [0.1, 0], [0.1, 1.2], [0, 1.2]], 0.1, { z: s * 8.9, y: 3 }, CONC));
    if (g.hi) { both((s) => { for (let i = 0; i < 5; i++) { g.box(0.1, 0.9, 1.2, { x: s * 4.2, y: 1.8, z: -7 + i * 3.5 }, { color: 0xffc878, glow: 0.45 }); g.box(0.16, 0.1, 1.4, { x: s * 4.24, y: 1.28, z: -7 + i * 3.5 }, CONC); } g.box(0.7, 0.55, 0.9, { x: s * 4.5, y: 0.6, z: 3 }, METAL); }); g.box(1.3, 2.1, 0.1, { y: 1.05, z: 9.0 }, { color: 0x4e4030 }); g.box(0.4, 0.15, 0.2, { y: 2.4, z: 9.1 }, lamp); }
  }),
};

export const STRUCTURES: Record<'fuel' | 'radarBase' | 'radarDish' | 'relayBase' | 'relayDish' | 'target', () => Pair> = {
  fuel: () => lod2((g) => { g.cyl(2.9, 2.9, 4.6, 24, { y: 2.6 }, { color: 0xb0a184, heat: 0.12 }); g.cyl(2.9, 0.6, 0.6, 24, { y: 5.2 }, { color: 0xa09274 }); g.cyl(3.15, 3.15, 0.35, 24, { y: 0.17 }, CONC); g.cyl(2.96, 2.96, 0.5, 24, { y: 3.6 }, { color: 0xa8521f }, false); if (g.hi) { for (let i = 0; i < 9; i++) g.box(0.6, 0.05, 0.05, { x: 3.05, y: 0.6 + i * 0.5, ry: Math.PI / 2 }, METAL); g.cyl(0.12, 0.12, 2.2, 8, { x: -2.6, y: 0.7, z: 1.9, rx: 1.4 }, METAL); g.cyl(0.3, 0.3, 0.3, 10, { y: 5.6 }, METAL); for (let i = 0; i < 10; i++) { const a = i * 0.628; g.cyl(0.025, 0.025, 0.8, 4, { x: Math.cos(a) * 2.7, y: 5.4, z: Math.sin(a) * 2.7 }, METAL); } } }),
  radarBase: () => lod2((g) => { g.box(6.6, 3.2, 6.6, { y: 1.6 }, { ...CONC, bevel: 0.2 }, 0.4, 0.4); g.cyl(1.5, 1.1, 2.6, 16, { y: 4.5 }, METAL); if (g.hi) { g.box(1.4, 2.0, 0.1, { x: -1.4, y: 1.0, z: 3.2 }, { color: 0x4e4636 }); both((s) => g.box(1.1, 1.0, 0.7, { x: s * 2, y: 0.5, z: -3.6 }, METAL)); g.box(0.6, 0.15, 0.2, { x: -1.4, y: 2.3, z: 3.2 }, lamp); for (let i = 0; i < 8; i++) { const a = i * 0.785; g.cyl(0.04, 0.04, 0.9, 4, { x: Math.cos(a) * 2.6, y: 3.6, z: Math.sin(a) * 2.6 }, METAL); } } }),
  radarDish: () => lod2((g) => { g.box(1.4, 0.8, 1.4, { y: 0.2 }, { ...METAL, heat: 0.7 }); g.sheet(18, 8, (u, v) => { const a = (u - 0.5) * 1.35; return [Math.sin(a) * 6.4, 0.5 + v * 3.9, 1.6 - Math.cos(a) * 2.6 + (v - 0.5) ** 2 * 1.5]; }, {}, { color: 0xb3a486 }); if (g.hi) { for (let i = 0; i < 5; i++) g.box(8, 0.08, 0.08, { y: 0.8 + i * 0.8, z: 0.55 }, METAL); for (let i = 0; i < 7; i++) g.box(0.08, 3.6, 0.08, { x: -3.6 + i * 1.2, y: 2.4, z: 0.6 }, METAL); } g.box(0.2, 0.2, 3.4, { y: 0.8, z: -1.4, rx: -0.3 }, METAL); g.box(0.8, 0.5, 0.5, { y: 1.7, z: -3 }, { color: 0xa8521f }); }),
  relayBase: () => lod2((g) => { g.box(6, 2.6, 6, { y: 1.3 }, { color: 0xa99a7c, bevel: 0.12 }); g.box(6.3, 0.25, 6.3, { y: 2.7 }, { color: 0x70634c }); g.cyl(0.7, 0.45, 5, 12, { y: 5.2 }, METAL); both((s) => { g.box(0.1, 0.8, 1.4, { x: s * 3.0, y: 1.6, z: 0.6 }, { color: 0xffc878, glow: 0.8 }); g.box(1.5, 1.2, 1.0, { x: s * 1.7, y: 0.6, z: -3.5 }, METAL); }); if (g.hi) { g.box(1.2, 2, 0.1, { y: 1, z: 3.02 }, { color: 0x4e4030 }); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; g.cyl(0.03, 0.03, 6.4, 4, { x: Math.cos(a) * 1.8, y: 5.2, z: Math.sin(a) * 1.8, rz: Math.cos(a) * 0.5, rx: -Math.sin(a) * 0.5 }, DARK); } g.sphere(0.16, { y: 8.4 }, { color: 0xff7a2a, glow: 1.5 }); } }),
  relayDish: () => lod2((g) => { g.box(0.6, 0.8, 0.6, {}, METAL); g.sheet(16, 8, (u, v) => { const a = u * Math.PI * 2, r = v * 2.3; return [Math.cos(a) * r, 0.6 + Math.sin(a) * r * 0.86, -0.9 + r * r * -0.13 + Math.sin(a) * r * 0.5]; }, {}, { color: 0xcfc3a8 }); g.cyl(0.04, 0.04, 1.8, 5, { y: 1.1, z: -1.8, rx: -1.1 }, DARK); g.sphere(0.16, { y: 1.5, z: -2.5 }, { color: 0xa8521f }); }),
  target: () => lod2((g) => { g.box(2.4, 2.4, 0.14, { y: 1.75 }, { color: 0x8d7650, bevel: 0.03 }); g.cyl(0.95, 0.95, 0.05, 24, { y: 1.75, z: 0.1, rx: Math.PI / 2 }, { color: 0xb9ab90 }); g.cyl(0.62, 0.62, 0.05, 24, { y: 1.75, z: 0.13, rx: Math.PI / 2 }, { color: 0xb5501f }); g.cyl(0.3, 0.3, 0.05, 20, { y: 1.75, z: 0.16, rx: Math.PI / 2 }, { color: 0xb9ab90 }); both((s) => { g.box(0.12, 3, 0.12, { x: s * 1.0, y: 1.5, z: -0.12 }, DARK); g.box(0.1, 1.7, 0.1, { x: s * 1.0, y: 0.7, z: -0.65, rx: 0.65 }, DARK); }); }),
};
