import { AI } from '../config/combat';
import { clamp, damp, turnToward, yawTo } from '../core/math';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';

/** Hostile drones orbit the last known position in slashing passes instead of hovering in the crosshair. */
export function flyDrone(sim: Sim, u: Unit, dt: number): void {
  const w = sim.world, engaged = u.state === 'engage' || u.state === 'cover' || u.state === 'retreat';
  u.phase += dt;
  let tx: number, ty: number, tz: number;
  if (engaged || u.state === 'search') {
    const dir = u.id & 1 ? 1 : -1, a = u.phase * 0.42 * dir + u.id * 1.7;
    const r = 34 + Math.sin(u.phase * 0.7 + u.id) * 16;
    tx = u.knownX + Math.cos(a) * r; tz = u.knownZ + Math.sin(a) * r;
    ty = Math.max(u.knownY + Math.sin(u.phase * 0.9 + u.id * 2) * 9, w.ground(tx, tz) + 13);
  } else {
    const wp = u.route.length ? u.route[u.routeIdx]! : null;
    if (wp && Math.hypot(wp[0] - u.x, wp[1] - u.z) < 14) u.routeIdx = (u.routeIdx + 1) % u.route.length;
    tx = wp ? wp[0] : u.homeX + Math.cos(u.phase * 0.25) * 30; tz = wp ? wp[1] : u.homeZ + Math.sin(u.phase * 0.25) * 30;
    ty = w.ground(tx, tz) + 32;
  }
  const n = sim.unitsNear(u.x, u.z, 12);
  for (let i = 0; i < n; i++) {
    const o = sim.nearUnit(i);
    if (o === u || !o.alive || o.kind !== 'drone') continue;
    const dx = u.x - o.x, dz = u.z - o.z, d = Math.hypot(dx, dz) || 1;
    if (d < 9) { tx += (dx / d) * 18; tz += (dz / d) * 18; ty += u.id > o.id ? 4 : -2; }
  }
  const speed = u.spec.speed * (engaged ? 1 : 0.45) * (u.blinded > 0 ? 0.4 : 1);
  const dx = tx - u.x, dy = ty - u.y, dz = tz - u.z, d = Math.hypot(dx, dy, dz) || 1, v = Math.min(speed, d * 1.2);
  const ax = clamp((dx / d) * v - u.vx, -1e3, 1e3), az = clamp((dz / d) * v - u.vz, -1e3, 1e3), al = Math.hypot(ax, az) || 1;
  const k = Math.min(1, (u.spec.accel * dt) / al);
  u.vx += ax * k; u.vz += az * k; u.vy = damp(u.vy, (dy / d) * v, 3, dt);
  u.x += u.vx * dt; u.y += u.vy * dt; u.z += u.vz * dt;
  sim.world.pushOut(u, 1, sim.tmpNormal);
  const floor = w.ground(u.x, u.z) + 5;
  if (u.y < floor) { u.y = damp(u.y, floor, 8, dt); u.vy = Math.max(0, u.vy); }
  u.speed = Math.hypot(u.vx, u.vz);
  const face = engaged ? yawTo(u.knownX - u.x, u.knownZ - u.z) : yawTo(u.vx, u.vz);
  u.yaw = turnToward(u.yaw, face, u.spec.turn * dt);
  const s = Math.sin(u.yaw), c = Math.cos(u.yaw);
  u.pitch = damp(u.pitch, clamp((u.vx * s + u.vz * c) * 0.022, -0.45, 0.45), 6, dt);
  u.roll = damp(u.roll, clamp((u.vx * -c + u.vz * s) * 0.022, -0.45, 0.45), 6, dt);
  void AI;
}
