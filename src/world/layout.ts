import { Rng } from '../core/rng';
import { BASE, SITES } from '../config/worldmap';
import { PROPS, type Prop, type PropKind } from './props';
import type { Terrain } from './terrain';

const Q = Math.PI / 2;

/** Places every static prop by function: gates on roads, storage by the yard, housing away from fuel. */
export function buildLayout(t: Terrain): Prop[] {
  const out: Prop[] = [];
  const rng = new Rng(911);
  const put = (kind: PropKind, x: number, z: number, yaw = 0, y = 0): void => {
    const s = PROPS[kind];
    out.push({ kind, x, y: t.heightAt(x, z) + y, z, yaw, hx: s.hx, hy: s.hy, hz: s.hz, cos: Math.cos(yaw), sin: Math.sin(yaw), variant: rng.next() });
  };
  buildBase(put, rng);

  // Air-defence pits: a ring of berms with an opening toward the road, plus a camouflage net and stores.
  for (const id of ['samA', 'samB', 'samC', 'samD'] as const) {
    const s = SITES[id];
    for (let i = 0; i < 9; i++) {
      if (i === 2) continue;
      const a = (i / 9) * Math.PI * 2;
      put('berm', s.x + Math.cos(a) * 17, s.z + Math.sin(a) * 17, -a + Q);
    }
    put('crate', s.x + 6, s.z - 9, 0.4);
    put('crate', s.x + 8.6, s.z - 8, 0.1);
    put('container', s.x - 9, s.z - 6, 0.9);
    put('sandbags', s.x + 27, s.z + 8, -0.4);
    put('sandbags', s.x - 26, s.z + 10, 0.5);
    put('tent', s.x - 27, s.z - 12, 0.3);
    put('mast', s.x - 10, s.z + 9);
  }

  const r = SITES.relay;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.2;
    if (i % 5 !== 1) put('barrier', r.x + Math.cos(a) * 26, r.z + Math.sin(a) * 26, -a + Q);
  }
  put('container', r.x + 11, r.z + 7, 0.2); put('container', r.x + 14, r.z + 6, 0.2);
  put('bunker', r.x - 13, r.z - 8, 0.6); put('tent', r.x - 10, r.z + 13, 1.2);
  put('sandbags', r.x + 5, r.z - 17, 0.1); put('sandbags', r.x - 4, r.z + 24, Math.PI);

  const g = SITES.range;
  for (let i = 0; i < 6; i++) put('barrier', g.x - 40 + i * 14, g.z - 46, 0);
  put('container', g.x + 38, g.z - 12, Q); put('container', g.x + 38, g.z - 9, Q); put('container', g.x + 38, g.z - 10.4, Q, 2.6);
  put('tent', g.x + 34, g.z + 14, 0.2); put('tent', g.x + 34, g.z + 27, 0.1);
  put('tower', g.x - 38, g.z + 24); put('sandbags', g.x - 10, g.z + 6, 0.2); put('sandbags', g.x + 12, g.z - 4, -0.3);
  put('crate', g.x + 26, g.z + 4, 0.3);

  const d = SITES.depot;
  for (let i = 0; i < 5; i++) put('container', d.x - 22 + (i % 3) * 3.4, d.z - 14 + Math.floor(i / 3) * 9, 0.05);
  put('net', d.x + 6, d.z + 4, 0.3); put('net', d.x + 20, d.z - 8, -0.2); put('tent', d.x - 8, d.z + 24, 1.4);
  put('sandbags', d.x + 28, d.z + 14, 2.2); put('sandbags', d.x - 30, d.z + 8, 1.4); put('tower', d.x + 4, d.z - 28);
  put('crate', d.x + 12, d.z + 16, 0.6); put('crate', d.x + 14.5, d.z + 15, 0.2);

  const c = SITES.camp;
  put('net', c.x - 12, c.z + 2, 0.5); put('net', c.x + 14, c.z - 9, 0.1); put('net', c.x + 4, c.z + 20, 0.8);
  put('tent', c.x + 20, c.z + 14, 0.7); put('tent', c.x - 24, c.z - 14, -0.4); put('tent', c.x - 14, c.z - 22, -0.4);
  put('sandbags', c.x + 1, c.z - 26, 0.2); put('sandbags', c.x + 30, c.z - 4, 1.4); put('crate', c.x - 4, c.z + 6, 0.2);
  put('mast', c.x + 28, c.z + 6);
  return out;
}

function buildBase(put: (k: PropKind, x: number, z: number, yaw?: number, y?: number) => void, rng: Rng): void {
  const { x: bx, z: bz, hx, hz } = BASE;
  // Perimeter wall with a south gate and a west gate, both on roads.
  for (let x = -hx + 4; x <= hx - 4; x += 6.4) {
    put('barrier', bx + x, bz - hz);
    if (Math.abs(x) > 11) put('barrier', bx + x, bz + hz);
  }
  for (let z = -hz + 4; z <= hz - 4; z += 6.4) {
    put('barrier', bx + hx, bz + z, Q);
    if (Math.abs(z) > 11) put('barrier', bx - hx, bz + z, Q);
  }
  for (const s of [-1, 1]) {
    put('gate', bx + s * 9.5, bz + hz); put('gate', bx - hx, bz + s * 9.5);
    put('sandbags', bx + s * 15, bz + hz + 9); put('sandbags', bx - hx - 9, bz + s * 15, Q);
    put('tower', bx + s * (hx - 9), bz - hz + 9); put('tower', bx + s * (hx - 9), bz + hz - 9);
  }
  put('tower', bx + 20, bz + hz - 8); put('tower', bx - hx + 8, bz - 20);
  // Hangar row along the north side, doors facing the apron.
  for (let i = 0; i < 4; i++) put('hangar', bx - 108 + i * 34, bz - hz + 26);
  // Barracks and tents in the south-west quarter.
  for (let i = 0; i < 3; i++) put('barracks', bx - 122 + i * 17, bz + 78);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) put('tent', bx - 64 + i * 10, bz + 60 + r * 20);
  // Container yard on the east side: three aisles, some stacked.
  for (let a = 0; a < 3; a++) for (let i = 0; i < 6; i++) {
    if (rng.chance(0.16)) continue;
    const cx = bx + 92 + a * 13, cz = bz - 8 + i * 8;
    put('container', cx, cz, rng.spread(0.05)); 
    if (rng.chance(0.4)) put('container', cx, cz, rng.spread(0.1), 2.6);
    if (rng.chance(0.55)) put('container', cx + 2.9, cz, rng.spread(0.04));
  }
  // Fuel farm berms in the south-east corner, kept away from housing.
  for (let i = 0; i < 4; i++) {
    put('berm', bx + 72 + i * 11, bz + 58); put('berm', bx + 72 + i * 11, bz + 104);
  }
  for (let i = 0; i < 4; i++) put('berm', bx + 118, bz + 64 + i * 11, Q);
  // Command block in the north-east: bunkers around the radar.
  put('bunker', bx + 58, bz - 92); put('bunker', bx + 108, bz - 92); put('bunker', bx + 58, bz - 52, Math.PI);
  put('mast', bx + 120, bz - 62); put('mast', bx + 128, bz - 74);
  // Lit poles along both inner roads.
  for (let i = 0; i < 6; i++) { put('pole', bx - 8, bz + 18 + i * 17); put('pole', bx - 136 + i * 21, bz - 9); }
  // Defensive positions around the plaza.
  for (const [x, z, y] of [[-26, -30, 0.3], [30, -28, -0.3], [-34, 26, 2.6], [34, 24, -2.6], [0, 42, Math.PI], [-60, 0, Q], [62, -2, Q]] as const) {
    put('sandbags', bx + x, bz + z, y);
  }
  for (let i = 0; i < 9; i++) put('crate', bx - 100 + i * 17 + rng.spread(2), bz - 58 + rng.spread(3), rng.spread(1));
  put('net', bx - 118, bz + 26, 0.1); put('net', bx - 100, bz + 40, 0.3);
}

/** Destructible fuel tanks, spawned as neutral units so chain reactions use the normal damage path. */
export const FUEL_TANKS: readonly [number, number][] = [
  [BASE.x + 78, BASE.z + 72], [BASE.x + 90, BASE.z + 72], [BASE.x + 102, BASE.z + 72], [BASE.x + 78, BASE.z + 88], [BASE.x + 90, BASE.z + 88], [BASE.x + 102, BASE.z + 88],
  [SITES.depot.x + 2, SITES.depot.z - 14], [SITES.depot.x + 13, SITES.depot.z - 22],
  [SITES.samC.x + 12, SITES.samC.z + 24], [SITES.samA.x + 22, SITES.samA.z + 20], [SITES.camp.x + 14, SITES.camp.z + 6],
];
export const RADAR_POS: readonly [number, number] = [BASE.x + 84, BASE.z - 72];
