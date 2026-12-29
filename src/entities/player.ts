import { FLIGHT, type DroneSpec, DRONES } from '../config/player';
import { GRAVITY } from '../config/combat';
import { MAP } from '../config/worldmap';
import type { UpgradeId } from '../config/upgrades';
import { approach, clamp, damp, wrapAngle } from '../core/math';
import type { Sim } from './sim';

export interface Controls {
  /** Strafe right, forward, climb: each -1..1. */
  mx: number; mz: number; up: number;
  /** Look deltas in radians, consumed by the next step. */
  dyaw: number; dpitch: number;
  fire: boolean;
  /** Edge-triggered requests, cleared once handled. */
  missile: boolean; cluster: boolean; flares: boolean; boost: boolean;
  thermal: boolean;
  chase: boolean;
  /** 0..1 aim assistance. */
  assist: number;
  touch: boolean;
}
export const makeControls = (): Controls => ({
  mx: 0, mz: 0, up: 0, dyaw: 0, dpitch: 0, fire: false, missile: false, cluster: false, flares: false, boost: false,
  thermal: false, chase: true, assist: 0, touch: false,
});
export const CHASE = { back: 6.2, up: 1.9 };

export class Player {
  spec: DroneSpec = DRONES.balanced;
  upgrades: ReadonlySet<UpgradeId> = new Set();
  alive = true;
  x = 0; y = 0; z = 0; px = 0; py = 0; pz = 0;
  vx = 0; vy = 0; vz = 0;
  yaw = 0; pitch = 0;
  /** Visual lean of the airframe. */
  leanF = 0; leanR = 0; pleanF = 0; pleanR = 0;
  hp = 100;
  heat = 0; overheated = false; fireAt = 0; lastShot = -9;
  missiles = 4; missileReload = 0; missileAt = 0;
  clusters = 1; clusterReload = 0;
  flares = 3; flareReload = 0; flareAt = 0;
  boost = 0; boostAt = 0; boostX = 0; boostZ = 0;
  crashAt = 0;
  lastHurt = -99;
  plateAt = 0;
  lastStandUsed = false;
  invulnUntil = 0;
  scanAt = 3; focusAt = 0; wingAt = 0;
  wingX = 0; wingY = 0; wingZ = 0; pwingX = 0; pwingY = 0; pwingZ = 0;
  /** Where the crosshair points in the world, and its unit direction. */
  aimX = 0; aimY = 0; aimZ = 0; dirX = 0; dirY = 0; dirZ = -1; aimDist = 400;
  aimUnit = -1;
  edge = 0;
  agl = 0;
  load = 0;

  has(id: UpgradeId): boolean { return this.upgrades.has(id); }

  reset(spec: DroneSpec, upgrades: ReadonlySet<UpgradeId>, x: number, y: number, z: number, yaw: number): void {
    this.spec = spec; this.upgrades = upgrades; this.alive = true;
    this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z;
    this.vx = this.vy = this.vz = 0; this.yaw = yaw; this.pitch = -0.08;
    this.leanF = this.leanR = this.pleanF = this.pleanR = 0;
    this.hp = spec.hp; this.heat = 0; this.overheated = false; this.fireAt = 0; this.lastShot = -9;
    this.missiles = spec.missiles; this.missileReload = 0; this.missileAt = 0;
    this.clusters = spec.clusters; this.clusterReload = 0;
    this.flares = spec.flares; this.flareReload = 0; this.flareAt = 0;
    this.boost = 0; this.boostAt = 0; this.crashAt = 0; this.lastHurt = -99; this.plateAt = 0;
    this.lastStandUsed = false; this.invulnUntil = FLIGHT.invulnAfterSpawn;
    this.scanAt = 3; this.focusAt = 0; this.wingAt = 0; this.edge = 0;
    this.wingX = this.pwingX = x + 3; this.wingY = this.pwingY = y + 1; this.wingZ = this.pwingZ = z + 2;
    this.aimUnit = -1;
  }
  get speed(): number { return Math.hypot(this.vx, this.vy, this.vz); }

  savePrev(): void {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pleanF = this.leanF; this.pleanR = this.leanR;
    this.pwingX = this.wingX; this.pwingY = this.wingY; this.pwingZ = this.wingZ;
  }

  fly(sim: Sim, c: Controls, dt: number): void {
    const s = this.spec, w = sim.world;
    this.yaw = wrapAngle(this.yaw + c.dyaw);
    this.pitch = clamp(this.pitch + c.dpitch, FLIGHT.pitchMin, FLIGHT.pitchMax);
    c.dyaw = c.dpitch = 0;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let mx = c.mx, mz = c.mz;
    const m = Math.hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }
    const wishX = cy * mx - sy * mz, wishZ = -sy * mx - cy * mz;

    if (c.boost && sim.time >= this.boostAt) {
      this.boost = FLIGHT.boostTime;
      this.boostAt = sim.time + FLIGHT.boostCooldown;
      if (m > 0.2) { const l = Math.hypot(wishX, wishZ); this.boostX = wishX / l; this.boostZ = wishZ / l; }
      else { this.boostX = -sy; this.boostZ = -cy; }
      sim.events.emit('boost', this.x, this.y, this.z);
      if (this.has('evade')) sim.breakTracks();
    }
    c.boost = false;

    let tx = wishX * s.speed + sim.windX * FLIGHT.windInfluence, tz = wishZ * s.speed + sim.windZ * FLIGHT.windInfluence;
    let accel = s.accel * (m > 0.05 ? 1 : 0.62);
    if (this.boost > 0) {
      this.boost -= dt;
      tx = this.boostX * s.speed * FLIGHT.boostSpeed; tz = this.boostZ * s.speed * FLIGHT.boostSpeed;
      accel = FLIGHT.boostAccel;
    }
    let ax = (tx - this.vx) * 3.2, az = (tz - this.vz) * 3.2;
    const al = Math.hypot(ax, az);
    if (al > accel) { ax *= accel / al; az *= accel / al; }
    this.vx += ax * dt; this.vz += az * dt;
    const ceil = FLIGHT.ceiling - this.agl;
    const wantY = c.up * FLIGHT.climbSpeed * (c.up > 0 ? clamp(ceil / 12, -0.3, 1) : 1) + (ceil < 0 ? ceil * 0.5 : 0);
    this.vy = approach(this.vy, wantY, FLIGHT.climbAccel * dt);

    this.edgeForces(sim, dt);
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    this.collide(sim);
    this.agl = this.y - w.ground(this.x, this.z);

    // Lean follows the horizontal force the airframe is producing.
    const fwd = -(ax * sy + az * cy), right = ax * cy - az * sy;
    const lim = FLIGHT.maxTilt * s.tilt;
    const gust = Math.sin(sim.time * 1.7) * sim.gust * 0.05;
    this.leanF = damp(this.leanF, clamp(fwd * FLIGHT.tiltPerAccel * s.tilt + mz * 0.13, -lim, lim), FLIGHT.tiltRate, dt);
    this.leanR = damp(this.leanR, clamp(right * FLIGHT.tiltPerAccel * s.tilt + mx * 0.15 + gust, -lim, lim), FLIGHT.tiltRate, dt);
    this.load = damp(this.load, clamp((Math.hypot(ax, az) + Math.abs(this.vy) + GRAVITY) / (accel + GRAVITY), 0, 1.4), 5, dt);
    this.updateAim(sim, c);
  }

  private edgeForces(sim: Sim, dt: number): void {
    const over = Math.max(Math.abs(this.x), Math.abs(this.z));
    this.edge = clamp((over - FLIGHT.edgeWarn) / (FLIGHT.edgeHard - FLIGHT.edgeWarn), 0, 1.5);
    if (over <= FLIGHT.edgeWarn) return;
    const push = this.edge * this.edge * FLIGHT.edgePush * dt;
    if (Math.abs(this.x) > FLIGHT.edgeWarn) this.vx -= Math.sign(this.x) * push;
    if (Math.abs(this.z) > FLIGHT.edgeWarn) this.vz -= Math.sign(this.z) * push;
    const lim = MAP.half - 20;
    this.x = clamp(this.x, -lim, lim); this.z = clamp(this.z, -lim, lim);
    void sim;
  }

  private collide(sim: Sim): void {
    const w = sim.world, n = sim.tmpNormal;
    for (let i = 0; i < 2; i++) if (w.pushOut(this, FLIGHT.radius, n) > 0) this.bump(sim, n.x, n.y, n.z);
    if (sim.pushOutOfUnits(this, FLIGHT.radius, n) > 0) this.bump(sim, n.x, n.y, n.z);
    const g = w.ground(this.x, this.z) + FLIGHT.minClearance;
    if (this.y < g) {
      const e = 1.5;
      const gx = (w.ground(this.x + e, this.z) - w.ground(this.x - e, this.z)) / (2 * e), gz = (w.ground(this.x, this.z + e) - w.ground(this.x, this.z - e)) / (2 * e);
      const l = Math.hypot(gx, 1, gz);
      this.y = g;
      this.bump(sim, -gx / l, 1 / l, -gz / l);
    }
  }
  private bump(sim: Sim, nx: number, ny: number, nz: number): void {
    const into = -(this.vx * nx + this.vy * ny + this.vz * nz);
    if (into <= 0) return;
    const k = into * (into > 4 ? 1 + FLIGHT.bounce : 1);
    this.vx += nx * k; this.vy += ny * k; this.vz += nz * k;
    if (into > FLIGHT.crashSpeed && sim.time > this.crashAt) {
      this.crashAt = sim.time + FLIGHT.crashCooldown;
      sim.events.emit('bump', this.x, this.y, this.z, into);
      sim.hurtPlayer((into - FLIGHT.crashSpeed) * FLIGHT.crashDamage, this.x - nx, this.y - ny, this.z - nz, 'crash');
    }
  }

  private updateAim(sim: Sim, c: Controls): void {
    const cp = Math.cos(this.pitch);
    this.dirX = -Math.sin(this.yaw) * cp; this.dirY = Math.sin(this.pitch); this.dirZ = -Math.cos(this.yaw) * cp;
    let ex = this.x, ey = this.y, ez = this.z, skip = 0;
    if (c.chase) {
      ex -= this.dirX * CHASE.back; ey += CHASE.up - this.dirY * CHASE.back; ez -= this.dirZ * CHASE.back; skip = CHASE.back + 2;
    }
    const hit = sim.castAim(ex + this.dirX * skip, ey + this.dirY * skip, ez + this.dirZ * skip, this.dirX, this.dirY, this.dirZ, 420);
    this.aimUnit = hit.unit;
    this.aimDist = Math.max(6, hit.t + skip);
    this.aimX = ex + this.dirX * this.aimDist; this.aimY = ey + this.dirY * this.aimDist; this.aimZ = ez + this.dirZ * this.aimDist;
  }
}
