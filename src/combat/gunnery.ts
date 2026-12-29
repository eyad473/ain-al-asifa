import { AI, ENEMY, GRAVITY } from '../config/combat';
import { isInfantry, type UnitKind } from '../config/units';
import { clamp, damp, turnToward, wrapAngle, yawTo } from '../core/math';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';

type GunSpec = (typeof ENEMY)['rifle'];
const GUNS: Partial<Record<UnitKind, GunSpec>> = { rifle: ENEMY.rifle, apc: ENEMY.mg, aa: ENEMY.flak, drone: ENEMY.droneGun, boss: ENEMY.bossGun };
type Heavy = 'shell' | 'rocket' | 'sam';
const HEAVY: Partial<Record<UnitKind, Heavy>> = { tank: 'shell', rocket: 'rocket', aa: 'sam', boss: 'sam' };

/** Muzzle offsets in turret space: x right, y up from the unit origin, z forward. */
export const MUZZLE: Partial<Record<UnitKind, readonly [number, number, number]>> = {
  tank: [0, 2.05, 5.4], apc: [0, 2.55, 1.9], aa: [0.95, 2.95, 3], rifle: [0.12, 1.42, 0.85], rocket: [0.2, 1.6, 0.8], drone: [0, -0.15, 0.7], boss: [0, 6.6, 7],
};

const aim = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, unit: -2, ok: false };
/** Picks what this unit shoots at. Without sight it can only use its memory. */
function acquire(sim: Sim, u: Unit): typeof aim {
  const p = sim.player;
  aim.ok = false; aim.vx = aim.vy = aim.vz = 0;
  if (u.siege && sim.defendId >= 0) {
    const r = sim.units[sim.defendId]!, near = Math.hypot(u.x - p.x, u.z - p.z) < 60 && u.sees;
    if (!near && r.alive && Math.hypot(u.x - r.x, u.z - r.z) < 125) {
      aim.x = r.x; aim.y = r.y + 4; aim.z = r.z; aim.unit = r.id; aim.ok = true;
      return aim;
    }
  }
  if (!p.alive || u.aware < 1 || u.knownAge > 2.5 || u.state === 'patrol') return aim;
  aim.unit = -2; aim.ok = true;
  aim.x = u.knownX; aim.y = u.knownY; aim.z = u.knownZ;
  if (u.sees) { aim.x = p.x; aim.y = p.y; aim.z = p.z; aim.vx = p.vx; aim.vy = p.vy; aim.vz = p.vz; }
  return aim;
}

export function trackTurret(sim: Sim, u: Unit, dt: number): void {
  const t = acquire(sim, u);
  let want = 0, gun = 0;
  if (t.ok) {
    want = wrapAngle(yawTo(t.x - u.x, t.z - u.z) - u.yaw);
    gun = Math.atan2(t.y - u.y - 2, Math.hypot(t.x - u.x, t.z - u.z));
  } else if (u.state === 'suspicious' || u.state === 'search') want = wrapAngle(yawTo(u.knownX - u.x, u.knownZ - u.z) - u.yaw);
  else if (u.state === 'patrol') want = Math.sin(sim.time * 0.4 + u.id) * 0.8;
  if (isInfantry(u.kind)) {
    if ((t.ok || u.state === 'suspicious') && u.speed < 0.6) { u.yaw = turnToward(u.yaw, wrapAngle(u.yaw + want), u.spec.turn * dt); u.turret = damp(u.turret, 0, 6, dt); }
    else u.turret = turnToward(u.turret, clamp(want, -1.2, 1.2), u.spec.turretTurn * dt);
  } else u.turret = turnToward(u.turret, want, u.spec.turretTurn * dt);
  const lim = u.kind === 'tank' ? 0.42 : 1.35;
  u.gun = damp(u.gun, clamp(gun, -0.15, lim), 4, dt);
}

const muzzle = { x: 0, y: 0, z: 0 };
export function muzzleOf(u: Unit, out: { x: number; y: number; z: number }, alt = 1): void {
  const m = MUZZLE[u.kind] ?? [0, 1, 1], y = u.yaw + u.turret, s = Math.sin(y), c = Math.cos(y), cg = Math.cos(u.gun);
  const f = m[2] * cg, r = m[0] * alt;
  out.x = u.x + c * r - s * f; out.z = u.z - s * r - c * f; out.y = u.y + m[1] * (1 - u.crouch * 0.35) + Math.sin(u.gun) * m[2];
}

export function stepGuns(sim: Sim, u: Unit, dt: number): void {
  if (u.blinded > 0) { u.burst = 0; u.tell = 0; return; }
  const t = acquire(sim, u);
  if (u.tell > 0) { chargeHeavy(sim, u, t.ok, dt); return; }
  if (!t.ok) { u.burst = 0; return; }
  const dist = Math.hypot(t.x - u.x, t.y - u.y, t.z - u.z);
  const off = Math.abs(wrapAngle(yawTo(t.x - u.x, t.z - u.z) - u.yaw - u.turret));
  const free = sim.activeShooters < sim.difficulty.attackers || t.unit >= 0;
  const heavy = HEAVY[u.kind];
  if (heavy && u.burst === 0 && sim.time >= u.heavyAt && off < 0.12 && free) {
    const h = ENEMY[heavy], high = t.y - sim.world.ground(t.x, t.z);
    const min = heavy === 'sam' ? 45 : 14;
    if (dist < h.range && dist > min && (u.sees || t.unit >= 0) && u.speed < 3.5 && (heavy !== 'sam' || high > 7) && (heavy !== 'shell' || Math.abs(t.y - u.y) < dist * 0.45)) {
      u.tell = h.tell; sim.activeShooters++;
      sim.events.emit('telegraph', u.x, u.y + u.spec.hy, u.z, h.tell, heavy, u.id);
      return;
    }
  }
  const g = GUNS[u.kind];
  if (!g) return;
  if (u.burst === 0) {
    if (sim.time < u.readyAt || dist > g.range || off > 0.25 || !free || (u.hasGoal && isInfantry(u.kind) && u.speed > 2.5)) return;
    u.burst = g.burst; u.shotAt = sim.time; sim.activeShooters++;
    startBurst(sim, u, g, dist);
  }
  if (sim.time < u.shotAt) return;
  u.shotAt = sim.time + g.gap;
  shoot(sim, u, g, dist);
  if (--u.burst === 0) { u.burstsFired++; u.readyAt = sim.time + g.pause * sim.rng.range(0.85, 1.3); }
}

/** The opening burst is a deliberate miss; later ones tighten with how long the player has stayed in view. */
function startBurst(sim: Sim, u: Unit, g: GunSpec, dist: number): void {
  const r = sim.rng, first = u.burstsFired === 0 && !u.siege;
  const settled = g.spread0 + (g.spread1 - g.spread0) * u.exposure;
  let e = (settled * dist) / (sim.difficulty.accuracy * sim.enemyAim);
  const a = r.range(0, Math.PI * 2);
  if (first) { e = Math.max(5.5, AI.firstBurstError * dist); u.errY = e * 0.5; }
  else u.errY = r.spread(e * 0.8);
  u.errX = Math.cos(a) * e; u.errZ = Math.sin(a) * e;
}
function shoot(sim: Sim, u: Unit, g: GunSpec, dist: number): void {
  const side = u.burst & 1 ? 1 : -1;
  muzzleOf(u, muzzle, side);
  const time = dist / g.speed, lead = 0.55 + 0.4 * u.exposure, r = sim.rng, j = dist * 0.006;
  let dx = aim.x + aim.vx * time * lead + u.errX + r.spread(j) - muzzle.x;
  let dy = aim.y + aim.vy * time * lead + u.errY + r.spread(j) - muzzle.y;
  let dz = aim.z + aim.vz * time * lead + u.errZ + r.spread(j) - muzzle.z;
  const l = Math.hypot(dx, dy, dz) || 1;
  dx /= l; dy /= l; dz /= l;
  // Never let rounds leave backwards through the hull when the target passes overhead.
  if (dy < -0.5 && u.kind !== 'drone') dy = -0.5;
  const kind = u.kind === 'aa' || u.kind === 'boss' ? 'flak' : 'bullet';
  const shot = sim.fire(kind, false, u.id, muzzle.x, muzzle.y, muzzle.z, dx * g.speed, dy * g.speed, dz * g.speed, g.damage, (g.range * 1.35) / g.speed);
  if (shot && aim.unit >= 0) shot.target = aim.unit;
  u.errX *= u.burstsFired ? 0.965 : 1; u.errZ *= u.burstsFired ? 0.965 : 1;
  sim.events.emit('shot', muzzle.x, muzzle.y, muzzle.z, 0, u.kind, u.id, dx, dy, dz);
}

function chargeHeavy(sim: Sim, u: Unit, ok: boolean, dt: number): void {
  u.tell -= dt;
  if (u.tell > 0) return;
  u.tell = 0;
  const kind = HEAVY[u.kind]!, h = ENEMY[kind];
  u.heavyAt = sim.time + h.pause * sim.rng.range(0.85, 1.35) * (u.kind === 'boss' ? 1.5 : 1);
  if (!ok) { u.heavyAt = sim.time + 1.5; return; }
  launchHeavy(sim, u, kind);
}
export function launchHeavy(sim: Sim, u: Unit, kind: Heavy): void {
  const t = acquire(sim, u);
  if (!t.ok) return;
  muzzleOf(u, muzzle);
  const h = ENEMY[kind], dist = Math.hypot(t.x - muzzle.x, t.y - muzzle.y, t.z - muzzle.z), time = dist / h.speed;
  let dx: number, dy: number, dz: number;
  if (kind === 'sam') {
    const y = u.yaw + u.turret;
    dx = -Math.sin(y) * 0.6; dy = 0.8; dz = -Math.cos(y) * 0.6;
  } else {
    dx = t.x + t.vx * time * 0.85 - muzzle.x; dz = t.z + t.vz * time * 0.85 - muzzle.z;
    dy = t.y + t.vy * time * 0.7 - muzzle.y + (kind === 'shell' ? 0.5 * GRAVITY * 0.35 * time * time : 0);
    const e = kind === 'shell' ? ENEMY.shell.spread * dist : 1;
    dx += sim.rng.spread(e); dy += sim.rng.spread(e * 0.5); dz += sim.rng.spread(e);
  }
  const l = Math.hypot(dx, dy, dz) || 1;
  dx /= l; dy /= l; dz /= l;
  const v = kind === 'sam' ? 24 : kind === 'rocket' ? 30 : h.speed;
  const life = kind === 'shell' ? 3.6 : kind === 'sam' ? ENEMY.sam.life : ENEMY.rocket.life;
  const m = sim.fire(kind, false, u.id, muzzle.x, muzzle.y, muzzle.z, dx * v, dy * v, dz * v, h.damage, life);
  if (m) { m.target = kind === 'shell' ? (t.unit >= 0 ? t.unit : -1) : t.unit; m.tx = t.x; m.ty = t.y; m.tz = t.z; }
  u.recoil = 1;
  sim.events.emit('launch', muzzle.x, muzzle.y, muzzle.z, 0, kind, u.id, dx, dy, dz);
  if (kind === 'sam' && t.unit === -2) sim.events.emit('incoming', muzzle.x, muzzle.y, muzzle.z, dist, kind, u.id);
}
