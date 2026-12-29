import { CANNON, CLUSTER, ENEMY, GRAVITY, MISSILE } from '../config/combat';
import { FLIGHT } from '../config/player';
import { isGroundVehicle, isInfantry } from '../config/units';
import { UPGRADE_TUNING } from '../config/upgrades';
import { clamp } from '../core/math';
import type { Projectile } from '../entities/projectile';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';
import { chooseDecoy } from './flares';
import { fireHoming } from './playerWeapons';

export function stepProjectiles(sim: Sim, dt: number): void {
  for (const m of sim.projectiles) {
    if (!m.active) continue;
    m.px = m.x; m.py = m.y; m.pz = m.z;
    m.age += dt; m.life -= dt;
    guide(sim, m, dt);
    const dx = m.vx * dt, dy = m.vy * dt, dz = m.vz * dt, d = Math.hypot(dx, dy, dz);
    if (m.life <= 0) { expire(sim, m); continue; }
    if (d < 1e-6) continue;
    if (!collide(sim, m, dx / d, dy / d, dz / d, d)) { m.x += dx; m.y += dy; m.z += dz; }
  }
}

function steer(m: Projectile, tx: number, ty: number, tz: number, turn: number, speed: number, accel: number, dt: number): void {
  const v = Math.hypot(m.vx, m.vy, m.vz) || 1;
  let dx = m.vx / v, dy = m.vy / v, dz = m.vz / v;
  let wx = tx - m.x, wy = ty - m.y, wz = tz - m.z;
  const l = Math.hypot(wx, wy, wz) || 1;
  wx /= l; wy /= l; wz /= l;
  const ang = Math.acos(clamp(dx * wx + dy * wy + dz * wz, -1, 1));
  if (ang > 1e-4) {
    const k = Math.min(1, (turn * dt) / ang);
    dx += (wx - dx) * k; dy += (wy - dy) * k; dz += (wz - dz) * k;
    const n = Math.hypot(dx, dy, dz) || 1;
    dx /= n; dy /= n; dz /= n;
  }
  const nv = Math.min(speed, v + accel * dt);
  m.vx = dx * nv; m.vy = dy * nv; m.vz = dz * nv;
}

function guide(sim: Sim, m: Projectile, dt: number): void {
  const p = sim.player;
  switch (m.kind) {
    case 'missile': case 'mini': {
      const u = m.target >= 0 ? sim.units[m.target]! : null;
      if (u && u.alive) {
        const lead = Math.min(0.8, Math.hypot(u.x - m.x, u.z - m.z) / MISSILE.speed);
        m.tx = u.x + u.vx * lead; m.ty = u.y + u.mid; m.tz = u.z + u.vz * lead;
      } else m.target = -1;
      // Climb a little first, then dive: the arc reads well and clears low cover.
      const far = Math.hypot(m.tx - m.x, m.tz - m.z), loft = m.target >= 0 && m.kind === 'missile' ? Math.min(14, far * 0.12) : 0;
      steer(m, m.tx, m.ty + loft, m.tz, m.age < 0.18 ? 0 : MISSILE.turn * (far < 45 ? 2 : 1), MISSILE.speed, MISSILE.accel, dt);
      break;
    }
    case 'sam': case 'rocket': {
      const cfg = m.kind === 'sam' ? ENEMY.sam : ENEMY.rocket;
      if (m.kind === 'sam' && !m.lost) {
        const was = m.decoy;
        m.decoy = chooseDecoy(m, sim.flares, sim.flareVolley, sim.rng);
        if (m.decoy >= 0 && was < 0) { sim.stats.dodged++; m.target = -1; sim.events.emit('lost-track', m.x, m.y, m.z); }
        if (m.decoy < 0 && was >= 0) m.lost = true;
      }
      if (m.decoy >= 0) { const f = sim.flares[m.decoy]!; m.tx = f.x; m.ty = f.y; m.tz = f.z; }
      else if (m.target === -2 && p.alive) { m.tx = p.x + p.vx * 0.25; m.ty = p.y; m.tz = p.z + p.vz * 0.25; }
      else if (m.target >= 0) { const u = sim.units[m.target]!; m.tx = u.x; m.ty = u.y + u.mid; m.tz = u.z; }
      if (!m.lost && (m.target !== -1 || m.decoy >= 0)) {
        // A missile that has been flown past does not get a second chance.
        const dot = (m.tx - m.x) * m.vx + (m.ty - m.y) * m.vy + (m.tz - m.z) * m.vz;
        if (dot < 0 && m.age > 0.8 && m.target === -2) { m.lost = true; m.target = -1; sim.stats.dodged++; sim.events.emit('lost-track', m.x, m.y, m.z); }
        else steer(m, m.tx, m.ty, m.tz, m.age < 0.35 ? cfg.turn * 0.4 : cfg.turn, cfg.speed, 60, dt);
      }
      break;
    }
    case 'shell': m.vy -= GRAVITY * 0.35 * dt; break;
    case 'bomblet':
      if (p.has('seeker')) seekVehicle(sim, m, dt);
      break;
    default: break;
  }
}
function seekVehicle(sim: Sim, m: Projectile, dt: number): void {
  let best: Unit | null = null, bd = CLUSTER.seekRadius;
  for (const u of sim.units) {
    if (!u.alive || u.team !== 'enemy' || !isGroundVehicle(u.kind)) continue;
    const tl = Math.max(0.05, (m.y - u.y) / -m.vy);
    const d = Math.hypot(u.x - m.x - m.vx * tl, u.z - m.z - m.vz * tl);
    if (d < bd) { bd = d; best = u; }
  }
  if (!best || bd < 0.5) return;
  const tl = Math.max(0.05, (m.y - best.y) / -m.vy), ex = best.x - m.x - m.vx * tl, ez = best.z - m.z - m.vz * tl, l = Math.hypot(ex, ez);
  m.x += (ex / l) * CLUSTER.seekSpeed * dt; m.z += (ez / l) * CLUSTER.seekSpeed * dt;
}

/** Tests one movement segment. Returns true when the projectile was consumed. */
function collide(sim: Sim, m: Projectile, dx: number, dy: number, dz: number, d: number): boolean {
  const wall = sim.world.raycast(m.x, m.y, m.z, dx, dy, dz, d, 3);
  let best = wall.t < 0 ? d : wall.t, hit: Unit | null = null;
  if (m.friendly || sim.defendId >= 0 || m.target >= 0) {
    const n = sim.unitsNear(m.x + dx * d * 0.5, m.z + dz * d * 0.5, d * 0.5 + 2);
    for (let i = 0; i < n; i++) {
      const u = sim.nearUnit(i);
      if (!u.active || (m.friendly ? u.team === 'friend' : u.team !== 'friend')) continue;
      // Split warheads are born inside the wreck they came from, so hulls do not stop them.
      if (!u.alive && (isInfantry(u.kind) || m.kind === 'mini')) continue;
      const grow = m.kind === 'round' ? (isInfantry(u.kind) ? 0.55 : u.kind === 'drone' ? 0.6 : 0.12) : 0.35;
      const t = sim.rayUnit(u, m.x, m.y, m.z, dx, dy, dz, best, grow);
      if (t >= 0 && t < best) { best = t; hit = u; }
    }
  }
  if (!m.friendly) { if (hitPlayer(sim, m, dx, dy, dz, best)) return true; }
  else if (m.kind === 'round' && intercept(sim, m, dx, dy, dz, best)) return true;
  if (!hit && wall.t < 0) return false;
  m.x += dx * best; m.y += dy * best; m.z += dz * best;
  impact(sim, m, hit, dx, dy, dz, wall.prop >= 0 && !hit);
  return !m.active;
}

function hitPlayer(sim: Sim, m: Projectile, dx: number, dy: number, dz: number, max: number): boolean {
  const p = sim.player;
  if (!p.alive) return false;
  const rx = p.x - m.x, ry = p.y - m.y, rz = p.z - m.z, along = rx * dx + ry * dy + rz * dz;
  if (along < -2) return false;
  const t = clamp(along, 0, max), miss = Math.hypot(rx - dx * t, ry - dy * t, rz - dz * t);
  const heavy = m.kind === 'shell' || m.kind === 'sam' || m.kind === 'rocket';
  const r = (heavy ? 2.6 : FLIGHT.radius * ENEMY.hitForgiveness) * p.spec.size;
  if (miss > r) {
    if (!m.whizzed && miss < 9 && along <= max) { m.whizzed = true; sim.events.emit('whiz', m.x + dx * t, m.y + dy * t, m.z + dz * t, heavy ? 1 : 0.4); }
    return false;
  }
  m.x += dx * t; m.y += dy * t; m.z += dz * t;
  const o = m.owner >= 0 ? sim.units[m.owner]! : null;
  if (heavy) sim.explode(m.x, m.y, m.z, splash(m), m.damage, m.kind, 'enemy');
  else sim.hurtPlayer(m.damage, o ? o.x : m.x - dx * 20, o ? o.y : m.y, o ? o.z : m.z - dz * 20, 'enemy');
  m.active = false;
  return true;
}
const splash = (m: Projectile): number => (m.kind === 'shell' ? ENEMY.shell.splash : m.kind === 'sam' ? ENEMY.sam.splash : ENEMY.rocket.splash);

/** Cannon rounds can knock down incoming missiles. */
function intercept(sim: Sim, m: Projectile, dx: number, dy: number, dz: number, max: number): boolean {
  for (const e of sim.projectiles) {
    if (!e.active || e.friendly || (e.kind !== 'sam' && e.kind !== 'rocket')) continue;
    const rx = e.x - m.x, ry = e.y - m.y, rz = e.z - m.z, t = clamp(rx * dx + ry * dy + rz * dz, 0, max);
    if (Math.hypot(rx - dx * t, ry - dy * t, rz - dz * t) > CANNON.interceptRadius) continue;
    e.active = false; m.active = false; sim.stats.intercepts++;
    sim.explode(e.x, e.y, e.z, 4, 0, 'intercept', 'cannon');
    return true;
  }
  return false;
}

function impact(sim: Sim, m: Projectile, u: Unit | null, dx: number, dy: number, dz: number, wall: boolean): void {
  const surface = u ? (isInfantry(u.kind) ? 'cloth' : 'metal') : wall ? 'wall' : 'dirt';
  switch (m.kind) {
    case 'round':
      sim.events.emit('impact', m.x, m.y, m.z, 1, surface, u ? u.id : -1, dx, dy, dz);
      if (u) {
        if (m.owner === -2 && u.team === 'enemy') sim.stats.hits++;
        sim.hitUnit(u, m.damage, m.owner === -3 ? 'wing' : 'cannon', dx, dz);
        if (isInfantry(u.kind) && sim.player.has('pierce')) { m.x += dx * 1.2; m.y += dy * 1.2; m.z += dz * 1.2; return; }
      } else suppress(sim, m.x, m.z);
      m.active = false;
      return;
    case 'bullet': case 'flak':
      sim.events.emit('impact', m.x, m.y, m.z, 0.6, surface, -1, dx, dy, dz);
      if (u) sim.hitUnit(u, m.damage * 0.5, 'enemy', dx, dz);
      m.active = false;
      return;
    case 'missile': case 'mini': {
      m.active = false;
      // The tracked unit counts too: a near miss that kills by blast still splits.
      const mini = m.kind === 'mini', prey = u ?? (m.target >= 0 ? sim.units[m.target]! : null), was = prey?.alive ?? false;
      if (u) {
        if (!mini && u.team === 'enemy') sim.stats.missileHits++;
        sim.hitUnit(u, m.damage, 'missile', dx, dz);
      }
      sim.explode(m.x, m.y, m.z, mini ? 3.5 : MISSILE.splash, mini ? 15 : MISSILE.splashDamage, m.kind, 'missile', u ? u.id : -1);
      if (prey && was && !prey.alive && !mini && sim.player.has('split')) splitWarhead(sim, prey);
      return;
    }
    case 'bomblet': {
      m.active = false;
      const before = sim.stats.kills;
      sim.explode(m.x, m.y + 0.3, m.z, CLUSTER.radius, CLUSTER.damage, 'bomblet', 'cluster');
      sim.weapons.clusterKills += sim.stats.kills - before;
      sim.stats.clusterBest = Math.max(sim.stats.clusterBest, sim.weapons.clusterKills);
      return;
    }
    case 'shell': case 'sam': case 'rocket':
      m.active = false;
      if (u) sim.hitUnit(u, m.damage * 0.8, 'enemy', dx, dz);
      sim.explode(m.x, m.y, m.z, splash(m), m.damage, m.kind, 'enemy', u ? u.id : -1);
  }
}
function suppress(sim: Sim, x: number, z: number): void {
  const n = sim.unitsNear(x, z, 5);
  for (let i = 0; i < n; i++) {
    const u = sim.nearUnit(i);
    if (u.alive && isInfantry(u.kind) && Math.hypot(u.x - x, u.z - z) < 5) u.suppressed = Math.min(3, u.suppressed + 0.6);
  }
}
function splitWarhead(sim: Sim, from: Unit): void {
  let made = 0;
  for (const u of sim.units) {
    if (made >= UPGRADE_TUNING.splitCount) break;
    if (!u.alive || u.team !== 'enemy' || u === from || u.invulnerable || Math.hypot(u.x - from.x, u.z - from.z) > UPGRADE_TUNING.splitRange) continue;
    const a = made * 2.1;
    fireHoming(sim, 'mini', from.x, from.y + from.spec.hy * 2 + 1, from.z, Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5, u.id, MISSILE.splitDamage);
    made++;
  }
}
function expire(sim: Sim, m: Projectile): void {
  m.active = false;
  if (m.kind === 'sam' || m.kind === 'rocket' || m.kind === 'missile') sim.explode(m.x, m.y, m.z, 4, 0, 'fizzle', 'cannon');
}
