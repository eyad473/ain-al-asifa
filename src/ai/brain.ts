import { AI, ENEMY } from '../config/combat';
import { isInfantry, isStatic } from '../config/units';
import { PROPS } from '../world/props';
import { yawTo } from '../core/math';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';
import { stepGuns, trackTurret } from '../combat/gunnery';
import { flyDrone } from './airDrone';
import { stepBoss } from './boss';
import { COMMAND_INTERVAL, commandSquads } from './commander';
import { nextState } from './fsm';
import { perceive } from './perception';
import { clearGoal, drive, resetPathBudget, setGoal, settle } from './steering';

export function stepAi(sim: Sim, dt: number): void {
  resetPathBudget();
  if (sim.tick % Math.round(COMMAND_INTERVAL * 60) === 0) commandSquads(sim, COMMAND_INTERVAL);
  let shooters = 0;
  for (const u of sim.units) if (u.alive && u.team === 'enemy' && (u.burst > 0 || u.tell > 0)) shooters++;
  sim.activeShooters = shooters;
  for (const u of sim.units) {
    if (!u.active) continue;
    if (!u.alive) { coast(sim, u, dt); continue; }
    if (u.team !== 'enemy' || u.kind === 'target') continue;
    u.stateTime += dt; u.knownAge += dt; u.hurry -= dt;
    u.suppressed = Math.max(0, u.suppressed - dt * 0.8);
    u.blinded = Math.max(0, u.blinded - dt);
    u.recoil = Math.max(0, u.recoil - dt * 2.2);
    if (u.kind === 'radar') continue;
    if (sim.time >= u.thinkAt) {
      u.thinkAt = sim.time + AI.thinkInterval;
      if (u.kind !== 'pod') { perceive(sim, u, AI.thinkInterval); think(sim, u); }
    }
    if (u.kind === 'pod' || isStatic(u.kind)) continue;
    if (u.kind === 'boss') { stepBoss(sim, u, dt); continue; }
    if (u.kind === 'drone') { flyDrone(sim, u, dt); stepGuns(sim, u, dt); continue; }
    if (u.tell > 0 && isInfantry(u.kind)) u.speed = 0;
    else drive(sim, u, throttle(u), dt);
    trackTurret(sim, u, dt);
    stepGuns(sim, u, dt);
    abilities(sim, u, dt);
  }
}

/** Dead hulls roll to a stop; falling soldiers are handled by the view. */
function coast(sim: Sim, u: Unit, dt: number): void {
  if (isInfantry(u.kind) || isStatic(u.kind)) return;
  if (u.kind === 'drone') {
    if (u.vy === 0 && u.y <= sim.world.ground(u.x, u.z) + 0.3) return;
    u.vy -= 9 * dt; u.x += u.vx * dt; u.z += u.vz * dt; u.y += u.vy * dt; u.roll += 5 * dt; u.yaw += 4 * dt;
    if (u.y < sim.world.ground(u.x, u.z) + 0.3) { u.y = sim.world.ground(u.x, u.z) + 0.25; u.vx = u.vz = u.vy = 0; sim.explode(u.x, u.y, u.z, 3.5, 0, 'drone', 'cannon'); }
    return;
  }
  if (Math.abs(u.speed) < 0.05) return;
  u.speed *= 1 - 2.2 * dt;
  u.x -= Math.sin(u.yaw) * u.speed * dt; u.z -= Math.cos(u.yaw) * u.speed * dt;
  settle(sim, u, dt);
}

const throttle = (u: Unit): number => {
  switch (u.state) {
    case 'patrol': return u.keepRoute ? 0.85 : 0.5;
    case 'suspicious': return 0;
    case 'search': return 0.65;
    default: return u.kind === 'aa' && u.burst > 0 ? 0 : 1;
  }
};

function think(sim: Sim, u: Unit): void {
  const before = u.state, inf = isInfantry(u.kind);
  const next = u.keepRoute && u.kind === 'truck' ? 'patrol' : nextState({
    state: u.state, stateTime: u.stateTime, aware: u.aware, sees: u.sees, knownAge: u.knownAge, hpFrac: u.hp / u.maxHp,
    suppressed: inf && u.suppressed > 1.2, infantry: inf, timid: u.kind === 'truck',
  });
  if (next !== before) {
    u.state = next; u.stateTime = 0;
    if (next === 'engage' && (before === 'patrol' || before === 'suspicious' || before === 'search')) {
      sim.events.emit('alert', u.x, u.y + u.spec.hy * 2, u.z, 0, u.kind, u.id);
      // A readable beat between being noticed and being shot at.
      u.readyAt = Math.max(u.readyAt, sim.time + 0.7 / sim.difficulty.reaction);
      if (before !== 'search') u.burstsFired = 0;
    }
    if (next === 'cover' && u.kind === 'tank' && sim.time > u.smokeAt) releaseSmoke(sim, u);
    if (next !== 'patrol' && !u.keepRoute) clearGoal(u);
  }
  u.crouch = 0;
  if (sim.defendId >= 0 && u.siege && u.state !== 'retreat' && !(u.sees && Math.hypot(u.x - sim.player.x, u.z - sim.player.z) < 60)) { siegeGoal(sim, u); return; }
  if (u.keepRoute) { followRoute(u); return; }
  switch (u.state) {
    case 'patrol': if (u.route.length) followRoute(u); else if (Math.hypot(u.x - u.homeX, u.z - u.homeZ) > 12 && !u.hasGoal) setGoal(u, u.homeX, u.homeZ); break;
    case 'suspicious': clearGoal(u); break;
    case 'search': if (!u.hasGoal) wander(sim, u); break;
    case 'engage': engage(sim, u); break;
    case 'cover': takeCover(sim, u); break;
    case 'retreat': retreat(sim, u); break;
  }
}

function followRoute(u: Unit): void {
  if (!u.route.length || u.hasGoal) return;
  const wp = u.route[u.routeIdx]!;
  if (Math.hypot(wp[0] - u.x, wp[1] - u.z) < 12) {
    if (u.routeIdx === u.route.length - 1 && !u.loopRoute) return;
    u.routeIdx = (u.routeIdx + 1) % u.route.length;
  }
  const to = u.route[u.routeIdx]!;
  setGoal(u, to[0], to[1]);
}
function wander(sim: Sim, u: Unit): void {
  const first = u.stateTime < 1, r = first ? 8 : 45;
  setGoal(u, u.knownX + sim.rng.spread(r), u.knownZ + sim.rng.spread(r));
}
function siegeGoal(sim: Sim, u: Unit): void {
  const r = sim.units[sim.defendId]!, d = Math.hypot(u.x - r.x, u.z - r.z);
  const stand = isInfantry(u.kind) ? 48 : u.kind === 'tank' ? 105 : 80;
  if (d > stand) { if (!u.hasGoal) setGoal(u, r.x, r.z); u.hurry = 1; } else clearGoal(u);
}

function preferredRange(u: Unit): number {
  switch (u.kind) {
    case 'tank': return 130;
    case 'apc': return 95;
    case 'aa': return 170;
    case 'rocket': return 95;
    default: return 65;
  }
}
function engage(sim: Sim, u: Unit): void {
  const dx = u.x - u.knownX, dz = u.z - u.knownZ, d = Math.hypot(dx, dz) || 1, pref = preferredRange(u);
  if (isInfantry(u.kind)) {
    u.hurry = 1.5;
    if (u.role === 'cover') { takeCover(sim, u); return; }
    u.crouch = u.hasGoal ? 0 : 1;
  }
  if (u.kind === 'truck') { retreat(sim, u); return; }
  if (u.hasGoal && u.stateTime < 12) return;
  if (u.role === 'flank') {
    // Circle to the side of the last known position rather than driving straight at it.
    const a = Math.atan2(dz, dx) + (u.id & 1 ? 1 : -1) * 1.15;
    setGoal(u, u.knownX + Math.cos(a) * pref * 0.8, u.knownZ + Math.sin(a) * pref * 0.8);
    u.stateTime = 0.1;
  } else if (d > pref * 1.35) setGoal(u, u.knownX + (dx / d) * pref, u.knownZ + (dz / d) * pref);
  else if (d < pref * 0.4 && u.kind !== 'rifle') setGoal(u, u.x + (dx / d) * 45, u.z + (dz / d) * 45);
  else if (u.kind === 'apc') {
    const a = Math.atan2(dz, dx) + (u.id & 1 ? 0.5 : -0.5);
    setGoal(u, u.knownX + Math.cos(a) * pref, u.knownZ + Math.sin(a) * pref);
  }
}

const nearProps = new Int32Array(128);
function takeCover(sim: Sim, u: Unit): void {
  u.hurry = 1.5;
  if (u.hasGoal) return;
  const inf = isInfantry(u.kind), w = sim.world, n = w.propsNear(u.x, u.z, inf ? 28 : 60, nearProps);
  let bx = 0, bz = 0, bd = Infinity;
  for (let i = 0; i < n; i++) {
    const p = w.props[nearProps[i]!]!;
    if (!PROPS[p.kind].cover || (!inf && p.hy < 1.7)) continue;
    const ax = p.x - u.knownX, az = p.z - u.knownZ, al = Math.hypot(ax, az) || 1;
    const depth = Math.min(p.hz, p.hx) + (inf ? 0.9 : 6);
    const cx = p.x + (ax / al) * depth, cz = p.z + (az / al) * depth;
    const d = Math.hypot(cx - u.x, cz - u.z) + (occupied(sim, u, cx, cz) ? 30 : 0);
    if (d < bd) { bd = d; bx = cx; bz = cz; }
  }
  if (bd < Infinity && bd > 1.6) setGoal(u, bx, bz);
  else if (inf) u.crouch = 1;
  else if (bd === Infinity && u.stateTime < 0.5) retreat(sim, u);
}
function occupied(sim: Sim, u: Unit, x: number, z: number): boolean {
  const n = sim.unitsNear(x, z, 2);
  for (let i = 0; i < n; i++) { const o = sim.nearUnit(i); if (o !== u && o.alive && Math.hypot(o.x - x, o.z - z) < 1.6) return true; }
  return false;
}
function retreat(sim: Sim, u: Unit): void {
  if (u.hasGoal) return;
  if (u.kind !== 'truck') for (const o of sim.units) {
    if (o.alive && o.kind === 'truck' && Math.hypot(o.x - u.x, o.z - u.z) < 260) { setGoal(u, o.x + 9, o.z + 5); return; }
  }
  const dx = u.x - u.knownX, dz = u.z - u.knownZ, d = Math.hypot(dx, dz) || 1, a = sim.rng.spread(0.7);
  const rx = (dx * Math.cos(a) - dz * Math.sin(a)) / d, rz = (dx * Math.sin(a) + dz * Math.cos(a)) / d;
  setGoal(u, Math.max(-640, Math.min(640, u.x + rx * 90)), Math.max(-640, Math.min(640, u.z + rz * 90)));
}

function releaseSmoke(sim: Sim, u: Unit): void {
  u.smokeAt = sim.time + AI.smokeCooldown;
  const a = yawTo(u.knownX - u.x, u.knownZ - u.z);
  sim.puffSmoke(u.x - Math.sin(a) * 7, u.y + 3, u.z - Math.cos(a) * 7);
}
function abilities(sim: Sim, u: Unit, dt: number): void {
  if (u.kind === 'tank' && u.hp < u.maxHp * 0.7 && sim.time > u.smokeAt && u.knownAge < 4) releaseSmoke(sim, u);
  if (u.kind === 'apc' && !u.deployed && u.hp < u.maxHp * AI.deployHp) {
    u.deployed = true;
    sim.events.emit('deploy', u.x, u.y, u.z, AI.deployCount, '', u.id);
    for (let i = 0; i < AI.deployCount; i++) {
      const bx = u.x + Math.sin(u.yaw) * (5 + i), bz = u.z + Math.cos(u.yaw) * (5 + i);
      const s = sim.spawn('rifle', bx + Math.cos(u.yaw) * (i - 1) * 1.8, bz - Math.sin(u.yaw) * (i - 1) * 1.8, u.yaw + Math.PI, 'enemy', 'dismount');
      s.squad = u.squad; s.aware = 1; s.knownX = u.knownX; s.knownY = u.knownY; s.knownZ = u.knownZ; s.knownAge = u.knownAge; s.siege = u.siege;
    }
  }
  if (u.kind === 'truck') for (const o of sim.units) {
    if (o !== u && o.alive && o.team === 'enemy' && !isInfantry(o.kind) && !isStatic(o.kind) && o.hp < o.maxHp && Math.hypot(o.x - u.x, o.z - u.z) < AI.repairRadius) {
      o.hp = Math.min(o.maxHp, o.hp + o.maxHp * AI.repairRate * dt);
    }
  }
}
void ENEMY;
