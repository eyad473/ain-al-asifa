import { AI } from '../config/combat';
import { isInfantry } from '../config/units';
import { approach, clamp, damp, turnToward, wrapAngle, yawTo } from '../core/math';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';

let pathBudget = 0;
export const resetPathBudget = (): void => { pathBudget = AI.pathsPerTick; };

export function setGoal(u: Unit, x: number, z: number): void {
  if (u.hasGoal && Math.hypot(u.goalX - x, u.goalZ - z) < 5) return;
  u.goalX = x; u.goalZ = z; u.hasGoal = true; u.needPath = true;
}
export const clearGoal = (u: Unit): void => { u.hasGoal = false; u.needPath = false; u.pathLen = 0; };

function requestPath(sim: Sim, u: Unit): void {
  if (!u.needPath || pathBudget <= 0) return;
  pathBudget--;
  u.needPath = false;
  u.pathLen = sim.world.nav.path(u.x, u.z, u.goalX, u.goalZ, u.path);
  u.pathIdx = 0;
  if (isInfantry(u.kind) && u.pathLen < u.path.length / 2) {
    // Soldiers may finish inside a cell that is closed to vehicles, such as behind sandbags.
    u.path[u.pathLen * 2] = u.goalX; u.path[u.pathLen * 2 + 1] = u.goalZ; u.pathLen++;
  }
  if (u.pathLen === 0) u.hasGoal = false;
}

/** Follows the current path with local avoidance. `throttle` scales top speed; returns true on arrival. */
export function drive(sim: Sim, u: Unit, throttle: number, dt: number): boolean {
  requestPath(sim, u);
  const inf = isInfantry(u.kind), reach = inf ? 1.1 : 6.5;
  let wantSpeed = 0, wantYaw = u.yaw, arrived = !u.hasGoal;
  while (u.hasGoal && u.pathIdx < u.pathLen) {
    const wx = u.path[u.pathIdx * 2]!, wz = u.path[u.pathIdx * 2 + 1]!, d = Math.hypot(wx - u.x, wz - u.z);
    if (d < reach || (!inf && passed(u, wx, wz, d))) { u.pathIdx++; continue; }
    wantYaw = yawTo(wx - u.x, wz - u.z);
    wantSpeed = u.spec.speed * throttle;
    if (u.pathIdx === u.pathLen - 1) wantSpeed = Math.min(wantSpeed, 1.2 + d * (inf ? 2 : 0.55));
    break;
  }
  if (u.hasGoal && !u.needPath && u.pathIdx >= u.pathLen) { arrived = true; u.hasGoal = false; }
  if (wantSpeed > 0) {
    const bias = avoid(sim, u, wantYaw);
    wantYaw += bias.turn; wantSpeed *= bias.slow;
  }
  if (inf) moveInfantry(sim, u, wantSpeed, wantYaw, dt); else moveVehicle(sim, u, wantSpeed, wantYaw, dt);
  unstick(sim, u, wantSpeed, dt);
  return arrived;
}
/** True once a vehicle has rolled past a waypoint it could not hit exactly. */
function passed(u: Unit, wx: number, wz: number, d: number): boolean {
  return d < 13 && -Math.sin(u.yaw) * (wx - u.x) - Math.cos(u.yaw) * (wz - u.z) < 0;
}

const biasOut = { turn: 0, slow: 1 };
function avoid(sim: Sim, u: Unit, yaw: number): typeof biasOut {
  biasOut.turn = 0; biasOut.slow = 1;
  const inf = isInfantry(u.kind), look = inf ? 3 : 9 + Math.abs(u.speed) * 0.9;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), n = sim.unitsNear(u.x, u.z, look);
  for (let i = 0; i < n; i++) {
    const o = sim.nearUnit(i);
    if (o === u || !o.active || o.kind === 'drone' || o.kind === 'pod' || (isInfantry(o.kind) && (!inf || !o.alive))) continue;
    const dx = o.x - u.x, dz = o.z - u.z, ahead = dx * fx + dz * fz, lat = dx * -fz + dz * fx;
    const width = Math.max(u.spec.hx, 0.5) + Math.max(o.spec.hx, 0.5) + (inf ? 0.3 : 1.6);
    if (ahead < 0 || ahead > look || Math.abs(lat) > width) continue;
    const near = 1 - ahead / look;
    const sameWay = o.alive && o.speed > 0.5 && Math.cos(o.yaw - u.yaw) > 0.5;
    if (sameWay) { biasOut.slow = Math.min(biasOut.slow, clamp((ahead - u.spec.hz - o.spec.hz) / 7, 0, 1)); continue; }
    // Positive lateral means the obstacle is on the right, so turn left (positive yaw).
    const dir = Math.abs(lat) < 0.4 ? (u.id & 1 ? 1 : -1) : Math.sign(lat);
    biasOut.turn += dir * near * 1.15;
    biasOut.slow = Math.min(biasOut.slow, 1 - near * 0.55);
  }
  biasOut.turn = clamp(biasOut.turn, -1.3, 1.3);
  return biasOut;
}

function moveInfantry(sim: Sim, u: Unit, want: number, yaw: number, dt: number): void {
  const s = want > 0 && u.hurry <= 0 ? Math.min(want, 2.1) : want;
  u.speed = approach(u.speed, s, u.spec.accel * dt);
  if (want > 0) u.yaw = turnToward(u.yaw, yaw, u.spec.turn * dt);
  u.vx = -Math.sin(u.yaw) * u.speed; u.vz = -Math.cos(u.yaw) * u.speed;
  integrate(sim, u, 0.45, dt);
  u.y = sim.world.ground(u.x, u.z);
  u.phase += u.speed * dt;
}

function moveVehicle(sim: Sim, u: Unit, want: number, yaw: number, dt: number): void {
  if (u.reverse > 0) {
    u.reverse -= dt;
    u.speed = approach(u.speed, -u.spec.speed * 0.45, u.spec.accel * dt);
    u.yaw = wrapAngle(u.yaw + u.spec.turn * (u.id & 1 ? 0.6 : -0.6) * dt);
  } else {
    const err = wrapAngle(yaw - u.yaw), align = Math.cos(clamp(err, -Math.PI, Math.PI));
    // Tracked hulls pivot in place; wheeled ones must keep rolling to turn.
    const pivot = u.kind === 'tank' || u.kind === 'aa' || u.kind === 'boss';
    const target = want * clamp(align, pivot ? 0 : 0.28, 1);
    u.speed = approach(u.speed, target, u.spec.accel * (target < u.speed ? 2 : 1) * dt);
    const rate = u.spec.turn * (pivot ? 1 : clamp(Math.abs(u.speed) / 3, 0, 1));
    if (want > 0) u.yaw = turnToward(u.yaw, yaw, rate * dt);
  }
  u.vx = -Math.sin(u.yaw) * u.speed; u.vz = -Math.cos(u.yaw) * u.speed;
  integrate(sim, u, u.kind === 'boss' ? 3 : Math.max(1.6, u.spec.hx * 1.15), dt);
  settle(sim, u, dt);
  u.phase += u.speed * dt;
}

const nrm = { x: 0, y: 0, z: 0 };
const probe = { x: 0, y: 0, z: 0 };
function integrate(sim: Sim, u: Unit, r: number, dt: number): void {
  u.x += u.vx * dt; u.z += u.vz * dt;
  probe.x = u.x; probe.y = u.y + 1.2; probe.z = u.z;
  if (sim.world.pushOut(probe, r, nrm) > 0 && Math.abs(nrm.y) < 0.5) { u.x = probe.x; u.z = probe.z; }
  const inf = isInfantry(u.kind), n = sim.unitsNear(u.x, u.z, 9);
  for (let i = 0; i < n; i++) {
    const o = sim.nearUnit(i);
    if (o === u || !o.active || o.kind === 'drone' || o.parent >= 0 || (isInfantry(o.kind) && (!inf || !o.alive))) continue;
    const min = r + Math.max(0.45, o.spec.hx * 1.1), dx = u.x - o.x, dz = u.z - o.z, d = Math.hypot(dx, dz);
    if (d >= min) continue;
    const push = (min - d) * (o.alive && !inf ? 0.5 : 1), k = d > 0.01 ? push / d : 0;
    u.x += k ? dx * k : push; u.z += dz * k;
  }
}
/** Seats a hull on the terrain from four contact points. */
export function settle(sim: Sim, u: Unit, dt: number): void {
  const w = sim.world, s = Math.sin(u.yaw), c = Math.cos(u.yaw), l = u.spec.hz * 0.75, b = u.spec.hx * 0.85;
  const f = w.ground(u.x - s * l, u.z - c * l), r = w.ground(u.x + s * l, u.z + c * l);
  const lt = w.ground(u.x - c * b, u.z + s * b), rt = w.ground(u.x + c * b, u.z - s * b);
  u.y = damp(u.y, Math.max((f + r + lt + rt) / 4, w.ground(u.x, u.z) - 0.1), 14, dt);
  u.pitch = damp(u.pitch, Math.atan2(f - r, 2 * l), 7, dt);
  u.roll = damp(u.roll, Math.atan2(rt - lt, 2 * b), 7, dt);
}

function unstick(sim: Sim, u: Unit, want: number, dt: number): void {
  if (want < 0.8 || u.reverse > 0) { if (want < 0.8) u.stuckTime = 0; return; }
  u.stuckTime += dt;
  if (Math.hypot(u.x - u.stuckX, u.z - u.stuckZ) > AI.stuckDistance) { u.stuckX = u.x; u.stuckZ = u.z; u.stuckTime = 0; if (u.stuckCount > 0 && sim.rng.chance(0.02)) u.stuckCount--; return; }
  if (u.stuckTime < AI.stuckTime) return;
  u.stuckTime = 0; u.stuckCount++; sim.stuckResolved++;
  if (isInfantry(u.kind)) { if (u.stuckCount % 2) u.pathIdx++; else clearGoal(u); return; }
  u.reverse = 1.3; u.needPath = u.hasGoal;
  if (u.stuckCount % 3 === 0 && u.pathIdx < u.pathLen - 1) u.pathIdx++;
  if (u.stuckCount % 5 === 0) { probe.x = u.x; probe.z = u.z; sim.world.nav.snap(probe); u.x = probe.x; u.z = probe.z; }
}
