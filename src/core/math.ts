export const TAU = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. */
export const damp = (a: number, b: number, rate: number, dt: number): number => a + (b - a) * (1 - Math.exp(-rate * dt));
export const wrapAngle = (a: number): number => {
  let r = (a + Math.PI) % TAU;
  if (r < 0) r += TAU;
  return r - Math.PI;
};
export const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;
/** Moves `a` toward `b` by at most `step` along the shortest arc. */
export const turnToward = (a: number, b: number, step: number): number => {
  const d = wrapAngle(b - a);
  return Math.abs(d) <= step ? b : wrapAngle(a + Math.sign(d) * step);
};
export const approach = (a: number, b: number, step: number): number => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
/** World convention: yaw 0 looks toward -Z (north), positive yaw turns left (counter-clockwise from above). */
export const yawTo = (dx: number, dz: number): number => Math.atan2(-dx, -dz);
export interface Vec3 { x: number; y: number; z: number }
