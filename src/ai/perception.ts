import { AI } from '../config/combat';
import { isInfantry } from '../config/units';
import { UPGRADE_TUNING } from '../config/upgrades';
import { clamp } from '../core/math';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';

/** Loudness radius of the player's drone. */
export function noiseRadius(sim: Sim): number {
  const p = sim.player;
  let r = AI.hearBase + p.speed * AI.hearSpeed;
  if (p.has('quiet') && p.speed < UPGRADE_TUNING.quietSpeed) r *= UPGRADE_TUNING.quietFactor;
  if (sim.time - p.lastShot < 0.6) r += AI.hearFire;
  return r * (1 - sim.cond.storm * 0.5);
}

export function viewRange(sim: Sim, u: Unit): number {
  let r = u.spec.view * sim.cond.sight;
  // Radar-equipped units suffer less at night but lose the player in ground clutter.
  if (u.kind === 'aa' || u.kind === 'boss') r = u.spec.view * (0.5 + 0.5 * sim.cond.sight) * (sim.player.agl < 7 ? 0.5 : 1);
  else if (sim.player.agl < 5) r *= 0.75;
  return r;
}

/** Updates awareness and the last known position. Called at the think rate, not every tick. */
export function perceive(sim: Sim, u: Unit, dt: number): void {
  const p = sim.player;
  u.sees = false;
  if (!p.alive || u.blinded > 0) { u.aware = Math.max(0, u.aware - AI.decay * dt); return; }
  const dx = p.x - u.x, dy = p.y - u.y - u.spec.hy, dz = p.z - u.z, d = Math.hypot(dx, dy, dz);
  const range = viewRange(sim, u) * (u.state === 'engage' ? 1.25 : 1);
  let gain = 0;
  if (d < range) {
    const face = u.yaw + u.turret, dot = (-Math.sin(face) * dx - Math.cos(face) * dz) / (Math.hypot(dx, dz) || 1);
    const inCone = dot > AI.frontCone || u.kind === 'aa' || u.kind === 'boss' || u.kind === 'drone' || u.state === 'engage' || d < 22;
    if (inCone && !sim.inSmoke(u.x, u.y + u.spec.hy, u.z, p.x, p.y, p.z)
      && sim.world.clearLine(u.x, u.y + Math.max(1.5, u.spec.hy * 1.6), u.z, p.x, p.y, p.z)) {
      u.sees = true;
      gain = AI.gain * (0.35 + 1.3 * (1 - d / range)) * sim.difficulty.reaction * (isInfantry(u.kind) ? 0.9 : 1);
    }
  }
  const noise = noiseRadius(sim);
  if (!u.sees && d < noise) {
    gain = Math.max(gain, 0.55 * (1 - d / noise) + 0.1);
    // Hearing alone gives only a rough bearing and never full certainty.
    if (u.aware < 0.8) {
      u.knownX = p.x + sim.rng.spread(d * 0.25); u.knownZ = p.z + sim.rng.spread(d * 0.25); u.knownY = p.y;
      if (u.knownAge > 3) u.knownAge = 3;
    } else gain = 0;
  }
  if (gain > 0) u.aware = clamp(u.aware + gain * dt, 0, 1.2);
  else u.aware = Math.max(0, u.aware - AI.decay * dt);
  if (u.sees && u.aware >= AI.suspicion) {
    u.knownX = p.x; u.knownY = p.y; u.knownZ = p.z; u.knownAge = 0;
  }
  if (u.sees && u.aware >= 1) u.exposure = Math.min(1, u.exposure + (dt / AI.exposureTime) * (p.speed > 24 ? 0.55 : 1));
  else u.exposure = Math.max(0, u.exposure - AI.exposureDecay * dt);
}
