import { describe, expect, it } from 'vitest';
import { noiseRadius } from '../src/ai/perception';
import { fireHoming } from '../src/combat/playerWeapons';
import { CONDITIONS } from '../src/config/conditions';
import { DIFFICULTIES, DRONES } from '../src/config/player';
import { UPGRADES, type UpgradeId } from '../src/config/upgrades';
import { STEP } from '../src/core/loop';
import { Sim } from '../src/entities/sim';
import { World } from '../src/world/world';

const world = new World(), X = 0, Z = 60;
/** A drone hovering north-facing over open ground, with the upgrades under test. */
function rig(...ups: UpgradeId[]): Sim {
  const s = new Sim({ world, seed: 5, drone: DRONES.balanced, difficulty: DIFFICULTIES.normal, upgrades: new Set(ups), conditions: { ...CONDITIONS.noon, windX: 0, windZ: 0 } });
  s.player.reset(DRONES.balanced, new Set(ups), X, world.ground(X, Z) + 22, Z, 0); s.player.invulnUntil = 0; return s;
}
const run = (s: Sim, sec: number, each?: () => void): void => { for (let t = 0; t < sec; t += STEP) { each?.(); s.step(STEP); } };
const calm = (s: Sim, kind: 'tank' | 'apc' | 'truck' | 'rifle', x: number, z: number, hp?: number) => { const u = s.spawn(kind, x, z, 0); u.blinded = Infinity; if (hp) u.hp = hp; return u; };
/** Points the nose at a unit every tick. */
const face = (s: Sim, u: { x: number; y: number; z: number; mid: number }) => () => { const p = s.player, dx = u.x - p.x, dy = u.y + u.mid - p.y, dz = u.z - p.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
const sam = (s: Sim, dist: number) => { const p = s.player, m = s.fire('sam', false, 0, p.x, p.y + 1, p.z - dist, 0, 0, 40, 30, 9)!; m.target = -2; return m; };

/** Each entry measures the same quantity with and without the upgrade, through the running simulation. */
const effects: Record<UpgradeId, (has: boolean) => number> = {
  pierce: (h) => { const s = rig(...(h ? ['pierce'] as const : [])), t = calm(s, 'tank', X, Z - 40), hp = t.hp; s.hitUnit(t, 10, 'cannon', 1, 0); return hp - t.hp; },
  dual: (h) => { const s = rig(...(h ? ['dual'] as const : [])), a = calm(s, 'tank', X - 4, Z - 70), b = calm(s, 'tank', X + 4, Z - 70), mid = { x: X, y: (a.y + b.y) / 2, z: Z - 70, mid: a.mid }; run(s, 4, face(s, mid)); s.controls.missile = true; run(s, 0.1, face(s, mid)); return s.stats.missiles; },
  killcool: (h) => { const s = rig(...(h ? ['killcool'] as const : [])); s.player.heat = 1; s.player.overheated = true; s.kill(calm(s, 'rifle', X, Z - 40), 'cannon', 0, -1); return s.player.overheated ? 0 : 1; },
  seeker: (h) => { const s = rig(...(h ? ['seeker'] as const : [])), t = calm(s, 'tank', X + 10.5, Z), hp = t.hp; s.controls.cluster = true; run(s, 4); return hp - Math.max(0, t.hp); },
  split: (h) => { const s = rig(...(h ? ['split'] as const : [])), t = calm(s, 'truck', X, Z - 50, 5), n = calm(s, 'tank', X + 24, Z - 60), hp = n.hp; const p = s.player; fireHoming(s, 'missile', p.x, p.y - 1, p.z, 0, -0.3, -1, t.id, 140); run(s, 5); expect(t.alive).toBe(false); return hp - Math.max(0, n.hp); },
  evade: (h) => { const s = rig(...(h ? ['evade'] as const : [])), m = sam(s, 60); s.controls.boost = true; s.controls.mx = 1; run(s, 0.1); return m.lost ? 1 : 0; },
  plate: (h) => { const s = rig(...(h ? ['plate'] as const : [])); s.hurtPlayer(30, 0, 0, 0, 'enemy'); return s.player.hp; },
  repair: (h) => { const s = rig(...(h ? ['repair'] as const : [])); s.hurtPlayer(80, 0, 0, 0, 'enemy'); run(s, 12); return s.player.hp; },
  blind: (h) => { const s = rig(...(h ? ['blind'] as const : [])), u = s.spawn('rifle', X, Z - 20, 0); s.controls.flares = true; run(s, 0.05); return u.blinded; },
  laststand: (h) => { const s = rig(...(h ? ['laststand'] as const : [])); s.hurtPlayer(999, 0, 0, 0, 'enemy'); return s.player.alive ? 1 : 0; },
  scan: (h) => { const s = rig(...(h ? ['scan'] as const : [])), u = calm(s, 'tank', X, Z + 120); run(s, 3); return u.scanned; },
  sticky: (h) => { const s = rig(...(h ? ['sticky'] as const : [])), t = calm(s, 'tank', X, Z - 60); run(s, 4, face(s, t)); s.player.yaw += Math.PI; run(s, 0.6); return s.weapons.lock.progress; },
  quiet: (h) => -noiseRadius(rig(...(h ? ['quiet'] as const : []))),
  focus: (h) => { const s = rig(...(h ? ['focus'] as const : [])); sam(s, 35); run(s, 0.1); return s.timeScale < 1 ? 1 : 0; },
  wingman: (h) => { const s = rig(...(h ? ['wingman'] as const : [])), t = calm(s, 'truck', X, Z - 60), hp = t.hp; run(s, 5, face(s, t)); return hp - t.hp; },
};
describe('every upgrade changes the running game', () => { for (const u of UPGRADES) it(`${u.id}`, () => { const without = effects[u.id](false), withIt = effects[u.id](true); expect(withIt, `without ${without}, with ${withIt}`).toBeGreaterThan(without); }); });
