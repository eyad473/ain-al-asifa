import type { UnitSpec } from '../config/units';
import { UPGRADE_TUNING } from '../config/upgrades';

export type Side = 'front' | 'side' | 'rear';

/** Which face a shot travelling along (dx,dz) strikes on a hull facing `yaw`. */
export function struckSide(yaw: number, dx: number, dz: number): Side {
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) return 'side';
  const dot = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / l;
  return dot > 0.6 ? 'rear' : dot < -0.6 ? 'front' : 'side';
}
export function cannonMultiplier(spec: UnitSpec, side: Side, pierce: boolean): number {
  const m = spec[side];
  return side === 'side' && pierce ? Math.min(1, m * UPGRADE_TUNING.pierceSide) : m;
}
export const missileMultiplier = (spec: UnitSpec, side: Side): number => (side === 'rear' ? spec.missileRear : 1);
/** Linear falloff to 25% at the rim. */
export const blastFalloff = (dist: number, radius: number): number => (dist >= radius ? 0 : 1 - 0.75 * (dist / radius));
/** Visible damage stage: 0 clean, 1 sparks, 2 smoke, 3 burning. */
export const damageStage = (hp: number, max: number): 0 | 1 | 2 | 3 => {
  const f = hp / max;
  return f > 0.75 ? 0 : f > 0.5 ? 1 : f > 0.25 ? 2 : 3;
};
