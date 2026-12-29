import { launchHeavy, stepGuns, trackTurret } from '../combat/gunnery';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';
import { drive, setGoal } from './steering';

/** Weak point offsets in hull space: x right, y up, z back. Two gun pods, then two heat exchangers. */
export const POD_OFFSETS: readonly (readonly [number, number, number])[] = [[-6.4, 3.6, -5.5], [6.4, 3.6, -5.5], [-4.2, 5.6, 8.2], [4.2, 5.6, 8.2]];
export const PHASE = { ventCycle: 7, ventOpen: 4.2, salvoGap: 0.55 };

export function spawnBoss(sim: Sim, x: number, z: number, yaw: number): Unit {
  const b = sim.spawn('boss', x, z, yaw, 'enemy', 'boss');
  b.invulnerable = true;
  POD_OFFSETS.forEach((o, i) => {
    const p = sim.spawn('pod', x, z, yaw, 'enemy', `pod${i}`);
    p.parent = b.id; p.ox = o[0]; p.oy = o[1]; p.oz = o[2];
    p.invulnerable = i >= 2;
  });
  placePods(sim, b);
  return b;
}
export const bossPhase = (sim: Sim, b: Unit): 1 | 2 | 3 => {
  let front = 0, rear = 0;
  for (const p of sim.units) if (p.active && p.alive && p.parent === b.id) { if (p.tag === 'pod0' || p.tag === 'pod1') front++; else rear++; }
  return front > 0 ? 1 : rear > 0 ? 2 : 3;
};
/** Exchangers only open on part of a cycle, which is the window to hit them. */
export const ventOpen = (time: number): boolean => time % PHASE.ventCycle < PHASE.ventOpen;

function placePods(sim: Sim, b: Unit): void {
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
  for (const p of sim.units) {
    if (!p.active || p.parent !== b.id) continue;
    p.x = b.x + c * p.ox + s * p.oz; p.z = b.z - s * p.ox + c * p.oz; p.y = b.y + p.oy - p.spec.hy; p.yaw = b.yaw;
    p.vx = b.vx; p.vz = b.vz;
  }
}

export function stepBoss(sim: Sim, b: Unit, dt: number): void {
  const phase = bossPhase(sim, b);
  if (phase !== b.phaseSeen) {
    if (b.phaseSeen > 0) sim.events.emit('phase', b.x, b.y + 5, b.z, phase, '', b.id);
    b.phaseSeen = phase;
    b.heavyAt = sim.time + 2;
  }
  b.invulnerable = phase < 3;
  for (const p of sim.units) if (p.alive && p.parent === b.id && p.oz > 0) p.invulnerable = phase === 1 || !ventOpen(sim.time);
  // The platform always knows roughly where a drone fighting it is: it carries its own radar.
  if (b.knownAge > 2 && Math.hypot(sim.player.x - b.x, sim.player.z - b.z) < 260 && sim.player.alive) {
    b.aware = 1; b.knownAge = 1; b.knownX = sim.player.x; b.knownY = sim.player.y; b.knownZ = sim.player.z;
  }
  if (!b.hasGoal && b.route.length) {
    b.routeIdx = (b.routeIdx + 1) % b.route.length;
    setGoal(b, b.route[b.routeIdx]![0], b.route[b.routeIdx]![1]);
  }
  drive(sim, b, b.aware >= 1 ? (phase === 3 ? 1.5 : 1) : 0, dt);
  placePods(sim, b);
  trackTurret(sim, b, dt);
  stepGuns(sim, b, dt);
  if (b.aware < 1 || !sim.player.alive) return;
  // Phase two and three add volleys on their own clock.
  if (phase >= 2 && sim.time > b.smokeAt) {
    b.smokeAt = sim.time + (phase === 3 ? 8 : 10);
    launchHeavy(sim, b, 'shell');
    if (phase === 3) launchHeavy(sim, b, 'sam');
  }
}
