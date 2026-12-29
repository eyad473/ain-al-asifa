import { CANNON, CLUSTER, FLARES, MISSILE } from '../config/combat';
import { FLIGHT } from '../config/player';
import { isInfantry } from '../config/units';
import { UPGRADE_TUNING } from '../config/upgrades';
import { clamp, damp } from '../core/math';
import type { Projectile } from '../entities/projectile';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';
import { type LockCandidate, LockTracker } from './lock';

const MAX_CANDIDATES = 24;
export class WeaponState {
  readonly lock = new LockTracker();
  readonly candidates: LockCandidate[] = Array.from({ length: MAX_CANDIDATES }, () => ({ id: -1, angle: 0, dist: 0, visible: false }));
  /** Predicted centre of the cluster footprint. */
  clusterX = 0; clusterY = 0; clusterZ = 0;
  side = 1;
  clusterKills = 0; clusterUntil = 0;
}

export function stepWeapons(sim: Sim, dt: number): void {
  const p = sim.player, c = sim.controls;
  spotting(sim, dt);
  updateLock(sim, dt);
  reloads(sim, dt);
  cannon(sim, dt);
  if (c.missile) { c.missile = false; launchMissiles(sim); }
  aimCluster(sim);
  if (c.cluster) { c.cluster = false; dropCluster(sim); }
  if (c.flares) { c.flares = false; popFlares(sim); }
  if (p.has('wingman')) wingman(sim, dt);
}

/** The player only gets markers for what the camera could plausibly see. Thermal ignores darkness, dust and camouflage. */
function spotting(sim: Sim, dt: number): void {
  const p = sim.player, thermal = sim.controls.thermal, k = sim.tick % 6;
  for (const u of sim.units) {
    if (!u.active || u.team === 'friend') continue;
    if (u.spotted > 0) u.spotted -= dt;
    if (!u.alive || u.id % 6 !== k) continue;
    const dx = u.x - p.x, dy = u.y + u.mid - p.y, dz = u.z - p.z, d = Math.hypot(dx, dy, dz);
    let range = thermal ? 330 : 280 * sim.cond.sight;
    if (!thermal && u.camo && u.stateTime >= 0 && u.aware < 1) range = Math.min(range, 42);
    if (isInfantry(u.kind)) range *= 0.72;
    if (d > range) continue;
    if ((dx * p.dirX + dy * p.dirY + dz * p.dirZ) / d < 0.72 && d > 25) continue;
    if (!thermal && sim.inSmoke(p.x, p.y, p.z, u.x, u.y + u.mid, u.z)) continue;
    if (!sim.world.clearLine(p.x, p.y, p.z, u.x, u.y + u.spec.hy * 1.7, u.z)) continue;
    u.spotted = 5; u.seenOnce = true;
  }
}

function updateLock(sim: Sim, dt: number): void {
  const p = sim.player, w = sim.weapons, cone = sim.controls.touch ? MISSILE.touchLockCone : MISSILE.lockCone;
  let n = 0;
  for (const u of sim.units) {
    if (!u.alive || !u.active || u.team === 'friend' || u.invulnerable || isInfantry(u.kind) || n >= MAX_CANDIDATES) continue;
    if (u.kind === 'fuel' && u.id !== p.aimUnit) continue;
    const dx = u.x - p.x, dy = u.y + u.mid - p.y, dz = u.z - p.z, d = Math.hypot(dx, dy, dz);
    if (d > MISSILE.lockRange || d < 4) continue;
    const angle = Math.acos(clamp((dx * p.dirX + dy * p.dirY + dz * p.dirZ) / d, -1, 1));
    if (angle > cone + 2.5 / d) continue;
    const slot = w.candidates[n++]!;
    slot.id = u.id; slot.angle = angle; slot.dist = d;
    slot.visible = u.spotted > 0 && (sim.controls.thermal || !sim.inSmoke(p.x, p.y, p.z, u.x, u.y + u.mid, u.z));
  }
  const tgt = w.lock.target;
  if (tgt >= 0 && !sim.units[tgt]!.alive) { w.lock.target = -1; w.lock.progress = 0; }
  if (p.missiles <= 0) { w.lock.reset(); return; }
  if (w.lock.update(w.candidates, n, dt, p.has('sticky'), p.has('dual'))) sim.events.emit('locked', p.x, p.y, p.z, 0, '', w.lock.target);
}

function reloads(sim: Sim, dt: number): void {
  const p = sim.player;
  if (p.missiles < p.spec.missiles) {
    p.missileReload += dt;
    if (p.missileReload >= MISSILE.reload) { p.missileReload = 0; p.missiles++; sim.events.emit('reload', p.x, p.y, p.z, 0, 'missile'); }
  }
  if (p.clusters < p.spec.clusters) {
    p.clusterReload += dt;
    if (p.clusterReload >= CLUSTER.cooldown) { p.clusterReload = 0; p.clusters++; sim.events.emit('reload', p.x, p.y, p.z, 0, 'cluster'); }
  }
  if (p.flares < p.spec.flares) {
    p.flareReload += dt;
    if (p.flareReload >= FLARES.reload) { p.flareReload = 0; p.flares++; sim.events.emit('reload', p.x, p.y, p.z, 0, 'flares'); }
  }
}

function assistTarget(sim: Sim): Unit | null {
  const p = sim.player;
  let best: Unit | null = null, bestA = 0.075;
  for (const u of sim.units) {
    if (!u.alive || !u.active || u.team !== 'enemy' || u.spotted <= 0 || u.invulnerable) continue;
    const dx = u.x - p.x, dy = u.y + u.mid - p.y, dz = u.z - p.z, d = Math.hypot(dx, dy, dz);
    if (d > 260) continue;
    const a = Math.acos(clamp((dx * p.dirX + dy * p.dirY + dz * p.dirZ) / d, -1, 1)) - u.spec.hx / d;
    if (a < bestA) { bestA = a; best = u; }
  }
  return best;
}

function cannon(sim: Sim, dt: number): void {
  const p = sim.player, c = sim.controls;
  if (sim.time - p.lastShot > CANNON.coolDelay) p.heat = Math.max(0, p.heat - CANNON.coolRate * dt * (p.overheated ? 1 / CANNON.overheatPenalty : 1));
  if (p.overheated && p.heat <= 0.02) p.overheated = false;
  if (!c.fire || p.overheated || sim.time < p.fireAt) return;
  p.fireAt = Math.max(p.fireAt + CANNON.interval, sim.time);
  p.lastShot = sim.time;
  p.heat += CANNON.heatPerShot;
  if (p.heat >= 1) { p.heat = 1; p.overheated = true; sim.events.emit('overheat', p.x, p.y, p.z); }
  const gx = p.x + p.dirX * 0.9, gy = p.y - FLIGHT.gunDrop, gz = p.z + p.dirZ * 0.9;
  let dx = p.aimX - gx, dy = p.aimY - gy, dz = p.aimZ - gz;
  let l = Math.hypot(dx, dy, dz) || 1;
  if (dx * p.dirX + dy * p.dirY + dz * p.dirZ < 0) { dx = p.dirX; dy = p.dirY; dz = p.dirZ; l = 1; }
  dx /= l; dy /= l; dz /= l;
  if (c.assist > 0) {
    const t = assistTarget(sim);
    if (t) {
      const d = Math.hypot(t.x - gx, t.z - gz), lead = d / CANNON.speed;
      let ax = t.x + t.vx * lead - gx, ay = t.y + t.mid - gy, az = t.z + t.vz * lead - gz;
      const al = Math.hypot(ax, ay, az); ax /= al; ay /= al; az /= al;
      dx += (ax - dx) * c.assist; dy += (ay - dy) * c.assist; dz += (az - dz) * c.assist;
    }
  }
  const s = CANNON.spread * (1 + p.heat), r = sim.rng;
  dx += r.spread(s); dy += r.spread(s); dz += r.spread(s);
  const shot = sim.fire('round', true, -2, gx, gy, gz, dx * CANNON.speed + p.vx * 0.4, dy * CANNON.speed + p.vy * 0.4, dz * CANNON.speed + p.vz * 0.4, CANNON.damage, CANNON.life);
  if (shot) sim.stats.shots++;
  sim.events.emit('shot', gx, gy, gz, p.heat, 'cannon', -2, dx, dy, dz);
}

export function fireHoming(sim: Sim, kind: 'missile' | 'mini', x: number, y: number, z: number, dx: number, dy: number, dz: number, target: number, damage: number): Projectile | null {
  const v = MISSILE.launchSpeed;
  const m = sim.fire(kind, true, -2, x, y, z, dx * v, dy * v, dz * v, damage, MISSILE.life);
  if (m) m.target = target;
  return m;
}
function launchMissiles(sim: Sim): void {
  const p = sim.player, w = sim.weapons;
  if (p.missiles <= 0 || sim.time < p.missileAt) { sim.events.emit('empty', p.x, p.y, p.z, 0, 'missile'); return; }
  p.missileAt = sim.time + MISSILE.cooldown;
  const targets = [w.lock.locked ? w.lock.target : -1];
  if (w.lock.locked && w.lock.secondLocked) targets.push(w.lock.second);
  for (const t of targets) {
    if (p.missiles <= 0) break;
    p.missiles--; w.side = -w.side; sim.stats.missiles++;
    const rx = Math.cos(p.yaw) * w.side, rz = -Math.sin(p.yaw) * w.side;
    const x = p.x + rx * 0.7 * p.spec.size, y = p.y - 0.4, z = p.z + rz * 0.7 * p.spec.size;
    const m = fireHoming(sim, 'missile', x, y, z, p.dirX, p.dirY + 0.06, p.dirZ, t, MISSILE.damage);
    if (m) { m.vx += p.vx * 0.6 + rx * 5; m.vz += p.vz * 0.6 + rz * 5; m.tx = p.aimX; m.ty = p.aimY; m.tz = p.aimZ; }
    sim.events.emit('launch', x, y, z, 0, 'missile', t, p.dirX, p.dirY, p.dirZ);
  }
}

function aimCluster(sim: Sim): void {
  const p = sim.player, w = sim.weapons;
  const h = Math.max(2, p.agl), t = h / CLUSTER.fallSpeed;
  w.clusterX = p.x + p.vx * t * 0.8; w.clusterZ = p.z + p.vz * t * 0.8;
  w.clusterY = sim.world.ground(w.clusterX, w.clusterZ);
}
function dropCluster(sim: Sim): void {
  const p = sim.player, w = sim.weapons;
  if (p.clusters <= 0) { sim.events.emit('empty', p.x, p.y, p.z, 0, 'cluster'); return; }
  p.clusters--; w.clusterKills = 0; w.clusterUntil = sim.time + 7;
  const t = Math.max(0.25, p.agl / CLUSTER.fallSpeed);
  for (let i = 0; i < CLUSTER.bomblets; i++) {
    // Golden-angle spiral gives an even footprint instead of random clumps.
    const a = i * 2.39996, r = CLUSTER.spread * Math.sqrt((i + 0.4) / CLUSTER.bomblets);
    const tx = w.clusterX + Math.cos(a) * r, tz = w.clusterZ + Math.sin(a) * r;
    const b = sim.fire('bomblet', true, -2, p.x, p.y - 0.7, p.z, (tx - p.x) / t, -CLUSTER.fallSpeed * sim.rng.range(0.86, 1.1), (tz - p.z) / t, CLUSTER.damage, 9);
    if (b) b.target = -1;
  }
  sim.events.emit('cluster', p.x, p.y, p.z);
}

function popFlares(sim: Sim): void {
  const p = sim.player;
  if (p.flares <= 0 || sim.time < p.flareAt) { sim.events.emit('empty', p.x, p.y, p.z, 0, 'flares'); return; }
  p.flares--; p.flareAt = sim.time + FLARES.cooldown; sim.flareVolley++; sim.stats.flares++;
  let made = 0;
  for (const f of sim.flares) {
    if (f.active || made >= FLARES.perUse) continue;
    const a = p.yaw + Math.PI * (0.5 + made / (FLARES.perUse - 1));
    f.active = true; f.life = FLARES.life * sim.rng.range(0.85, 1);
    f.x = f.px = p.x; f.y = f.py = p.y; f.z = f.pz = p.z;
    f.vx = p.vx * 0.3 + Math.cos(a) * 22; f.vy = 7 + sim.rng.spread(3); f.vz = p.vz * 0.3 - Math.sin(a) * 22;
    made++;
  }
  sim.events.emit('flare', p.x, p.y, p.z);
  if (p.has('blind')) for (const u of sim.units) {
    if (u.alive && u.team === 'enemy' && Math.hypot(u.x - p.x, u.y - p.y, u.z - p.z) < FLARES.blindRadius) { u.blinded = FLARES.blindTime; u.exposure = 0; }
  }
}

function wingman(sim: Sim, dt: number): void {
  const p = sim.player, T = UPGRADE_TUNING;
  const bx = Math.cos(p.yaw) * 4 + Math.sin(p.yaw) * 2.5, bz = -Math.sin(p.yaw) * 4 + Math.cos(p.yaw) * 2.5;
  p.wingX = damp(p.wingX, p.x + bx, 3.4, dt); p.wingZ = damp(p.wingZ, p.z + bz, 3.4, dt);
  p.wingY = Math.max(damp(p.wingY, p.y + 1.2 + Math.sin(sim.time * 1.6) * 0.3, 3.4, dt), sim.world.ground(p.wingX, p.wingZ) + 1);
  if (sim.time < p.wingAt) return;
  const id = p.aimUnit >= 0 && sim.units[p.aimUnit]!.team === 'enemy' ? p.aimUnit : sim.weapons.lock.target;
  if (id < 0) return;
  const u = sim.units[id]!;
  const dx = u.x + u.vx * 0.3 - p.wingX, dy = u.y + u.mid - p.wingY, dz = u.z + u.vz * 0.3 - p.wingZ, d = Math.hypot(dx, dy, dz);
  if (!u.alive || d > T.wingRange) return;
  p.wingAt = sim.time + T.wingInterval;
  const b = sim.fire('round', true, -3, p.wingX, p.wingY, p.wingZ, (dx / d) * CANNON.speed, (dy / d) * CANNON.speed, (dz / d) * CANNON.speed, T.wingDamage, 1);
  if (b) sim.events.emit('shot', p.wingX, p.wingY, p.wingZ, 0, 'wing', -3, dx / d, dy / d, dz / d);
}
