import { FLARES } from '../config/combat';
import type { Flare, Projectile } from '../entities/projectile';
import type { Rng } from '../core/rng';

/** Decides once per flare volley whether a guided missile breaks away. Returns the flare index or -1. */
export function chooseDecoy(m: Projectile, flares: readonly Flare[], volley: number, rng: Rng): number {
  if (m.decoy >= 0 && flares[m.decoy]!.active) return m.decoy;
  if (m.decoyRolled === volley) return -1;
  let best = -1, bd = FLARES.radius;
  for (let i = 0; i < flares.length; i++) {
    const f = flares[i]!;
    if (!f.active) continue;
    const d = Math.hypot(f.x - m.x, f.y - m.y, f.z - m.z);
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0) return -1;
  m.decoyRolled = volley;
  return rng.chance(FLARES.decoyChance) ? best : -1;
}
