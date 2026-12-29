import { AI, FLARES } from '../config/combat';
import { DIFFICULTIES, type Difficulty, type DroneSpec, DRONES } from '../config/player';
import { CORPSE_LIFETIME, isInfantry, isStatic, MAX_UNITS, UNITS, WRECK_LIFETIME, type UnitKind } from '../config/units';
import { UPGRADE_TUNING, type UpgradeId } from '../config/upgrades';
import { MAP } from '../config/worldmap';
import { EventQueue } from '../core/events';
import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import { SpatialHash } from '../core/spatialHash';
import { blastFalloff, cannonMultiplier, missileMultiplier, struckSide } from '../combat/damage';
import { stepProjectiles } from '../combat/projectiles';
import { stepWeapons, WeaponState } from '../combat/playerWeapons';
import { stepAi } from '../ai/brain';
import { slab, type World } from '../world/world';
import { type Controls, makeControls, Player } from './player';
import { Flare, MAX_FLARES, MAX_PROJECTILES, MAX_SMOKE, Projectile, type ProjectileKind, SmokeCloud } from './projectile';
import { type Team, Unit } from './unit';

export interface Conditions { windX: number; windZ: number; gust: number; sight: number; dark: number; storm: number }
export interface SimOptions {
  world: World; seed: number; difficulty?: Difficulty; drone?: DroneSpec; upgrades?: ReadonlySet<UpgradeId>; conditions?: Partial<Conditions>;
}
export type DamageSource = 'cannon' | 'missile' | 'cluster' | 'blast' | 'crash' | 'wing' | 'enemy';

interface PendingBlast { at: number; x: number; y: number; z: number; r: number; dmg: number; tag: string }

export class Stats {
  shots = 0; hits = 0; missiles = 0; missileHits = 0; damage = 0; flares = 0; dodged = 0; kills = 0; score = 0;
  rearKills = 0; chain = 0; thermalKills = 0; clusterBest = 0; intercepts = 0;
  readonly byKind: Partial<Record<UnitKind, number>> = {};
}

/** The whole game state. Knows nothing about rendering, sound or the DOM. */
export class Sim {
  readonly world: World;
  readonly rng: Rng;
  readonly events = new EventQueue();
  readonly units: Unit[] = [];
  readonly projectiles: Projectile[] = [];
  readonly flares: Flare[] = [];
  readonly smoke: SmokeCloud[] = [];
  readonly player = new Player();
  readonly controls: Controls = makeControls();
  readonly weapons = new WeaponState();
  readonly stats = new Stats();
  readonly difficulty: Difficulty;
  readonly cond: Conditions;
  time = 0;
  tick = 0;
  windX = 0; windZ = 0; gust = 0;
  flareVolley = 0;
  slowmo = 0;
  /** Friendly structure the enemy is trying to reach, or -1. */
  defendId = -1;
  /** Enemy accuracy multiplier set by mission scripts. */
  enemyAim = 1;
  /** Debug counters read by the bot tests. */
  stuckResolved = 0;
  activeShooters = 0;
  onKill: ((u: Unit, src: DamageSource) => void) | null = null;
  readonly tmpNormal = { x: 0, y: 0, z: 0 };
  readonly near = new Int32Array(256);
  private readonly hash = new SpatialHash(MAP.half, 32, 2048);
  private readonly blasts: PendingBlast[] = [];
  private readonly aimHit = { t: 0, unit: -1 };

  constructor(o: SimOptions) {
    this.world = o.world;
    this.rng = new Rng(o.seed);
    this.difficulty = o.difficulty ?? DIFFICULTIES.normal;
    this.cond = { windX: 1.5, windZ: 1, gust: 0.4, sight: 1, dark: 0, storm: 0, ...o.conditions };
    for (let i = 0; i < MAX_UNITS; i++) this.units.push(new Unit(i));
    for (let i = 0; i < MAX_PROJECTILES; i++) this.projectiles.push(new Projectile());
    for (let i = 0; i < MAX_FLARES; i++) this.flares.push(new Flare());
    for (let i = 0; i < MAX_SMOKE; i++) this.smoke.push(new SmokeCloud());
    this.player.reset(o.drone ?? DRONES.balanced, o.upgrades ?? new Set(), 0, 60, 0, 0);
  }

  step(dt: number): void {
    this.time += dt; this.tick++;
    const p = this.player, c = this.cond;
    this.gust = c.gust * (0.6 + 0.4 * Math.sin(this.time * 0.53) + 0.3 * Math.sin(this.time * 1.31));
    this.windX = c.windX * (1 + this.gust * 0.5); this.windZ = c.windZ * (1 + this.gust * 0.5);
    p.savePrev();
    this.hash.clear();
    for (const u of this.units) {
      if (!u.active) continue;
      u.savePrev();
      this.hash.insert(u.id, u.x, u.z, Math.max(u.spec.hx, u.spec.hz));
    }
    if (p.alive) { p.fly(this, this.controls, dt); this.passives(dt); stepWeapons(this, dt); }
    stepAi(this, dt);
    stepProjectiles(this, dt);
    this.stepBlasts();
    this.lifetimes(dt);
  }

  // ---- queries -------------------------------------------------------------------------------------------------
  unitsNear(x: number, z: number, r: number): number { return this.hash.query(x, z, r, this.near); }
  nearUnit(i: number): Unit { return this.units[this.near[i]!]!; }

  /** Entry distance of a ray into a unit's oriented hull, or -1. `grow` enlarges the volume. */
  rayUnit(u: Unit, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, grow = 0): number {
    const s = u.spec, c = Math.cos(u.yaw), n = Math.sin(u.yaw);
    const rx = ox - u.x, rz = oz - u.z;
    return slab(rx * c - rz * n, oy - u.y - u.mid, rx * n + rz * c, dx * c - dz * n, dy, dx * n + dz * c, s.hx + grow, s.hy + grow, s.hz + grow, max);
  }
  castAim(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): { t: number; unit: number } {
    const w = this.world.raycast(ox, oy, oz, dx, dy, dz, max, 6);
    let best = w.t < 0 ? max : w.t, unit = -1;
    for (const u of this.units) {
      if (!u.active || u.team === 'friend' || (!u.alive && isInfantry(u.kind))) continue;
      const rx = u.x - ox, ry = u.y + u.mid - oy, rz = u.z - oz, along = rx * dx + ry * dy + rz * dz;
      const reach = u.spec.hz + u.spec.hy;
      if (along < -reach || along > best + reach) continue;
      if (rx * rx + ry * ry + rz * rz - along * along > reach * reach) continue;
      const t = this.rayUnit(u, ox, oy, oz, dx, dy, dz, best);
      if (t >= 0 && t < best) { best = t; unit = u.id; }
    }
    this.aimHit.t = best; this.aimHit.unit = unit;
    return this.aimHit;
  }
  inSmoke(x: number, y: number, z: number, tx: number, ty: number, tz: number): boolean {
    const dx = tx - x, dy = ty - y, dz = tz - z, l2 = dx * dx + dy * dy + dz * dz || 1;
    for (const s of this.smoke) {
      if (!s.active) continue;
      const t = clamp(((s.x - x) * dx + (s.y - y) * dy + (s.z - z) * dz) / l2, 0, 1);
      if (Math.hypot(x + dx * t - s.x, y + dy * t - s.y, z + dz * t - s.z) < s.r) return true;
    }
    return false;
  }
  /** Sphere against vehicle hulls, wrecks included. */
  pushOutOfUnits(p: { x: number; y: number; z: number }, r: number, n: { x: number; y: number; z: number }): number {
    const count = this.unitsNear(p.x, p.z, 14);
    let depth = 0;
    for (let i = 0; i < count; i++) {
      const u = this.nearUnit(i), s = u.spec;
      if (isInfantry(u.kind) || !u.active) continue;
      const c = Math.cos(u.yaw), sn = Math.sin(u.yaw), dx = p.x - u.x, dz = p.z - u.z;
      const lx = dx * c - dz * sn, lz = dx * sn + dz * c, ly = p.y - u.y - u.mid;
      const ox = s.hx + r - Math.abs(lx), oy = s.hy + r - Math.abs(ly), oz = s.hz + r - Math.abs(lz);
      if (ox <= 0 || oy <= 0 || oz <= 0) continue;
      let nx = 0, ny = 0, nz = 0, d: number;
      if (ox < oy && ox < oz) { d = ox; nx = Math.sign(lx) || 1; } else if (oz < oy) { d = oz; nz = Math.sign(lz) || 1; } else { d = s.hy + r - ly; ny = 1; }
      n.x = nx * c + nz * sn; n.y = ny; n.z = -nx * sn + nz * c;
      p.x += n.x * d; p.y += n.y * d; p.z += n.z * d;
      depth = Math.max(depth, d);
    }
    return depth;
  }

  // ---- spawning ------------------------------------------------------------------------------------------------
  spawn(kind: UnitKind, x: number, z: number, yaw = 0, team: Team = 'enemy', tag = ''): Unit {
    let slot = this.units.find((u) => !u.active);
    if (!slot) {
      // Recycle the oldest corpse or wreck rather than dropping a mission-critical spawn.
      for (const u of this.units) if (!u.alive && (!slot || u.deadTime > slot.deadTime)) slot = u;
      slot ??= this.units[this.units.length - 1]!;
    }
    const pos = { x, z };
    if (!isStatic(kind) && kind !== 'drone') this.world.nav.snap(pos);
    const g = this.world.ground(pos.x, pos.z);
    slot.reset(kind, team, pos.x, kind === 'drone' ? g + 40 : g, pos.z, yaw, team === 'enemy' ? this.difficulty.hp : 1);
    slot.tag = tag;
    slot.thinkAt = this.time + this.rng.range(0, AI.thinkInterval);
    slot.readyAt = this.time + this.rng.range(0.5, 2);
    slot.heavyAt = this.time + this.rng.range(2.5, 6);
    slot.phase = this.rng.range(0, 10);
    return slot;
  }
  fire(kind: ProjectileKind, friendly: boolean, owner: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, damage: number, life: number): Projectile | null {
    for (const p of this.projectiles) {
      if (p.active) continue;
      p.active = true; p.kind = kind; p.friendly = friendly; p.owner = owner;
      p.x = p.px = x; p.y = p.py = y; p.z = p.pz = z; p.vx = vx; p.vy = vy; p.vz = vz;
      p.damage = damage; p.life = life; p.age = 0; p.target = -1; p.decoy = -1; p.decoyRolled = -1; p.lost = false; p.whizzed = false; p.weak = false; p.serial++;
      return p;
    }
    return null;
  }
  puffSmoke(x: number, y: number, z: number): void {
    const s = this.smoke.find((c) => !c.active) ?? this.smoke[0]!;
    s.active = true; s.x = x; s.y = y; s.z = z; s.r = AI.smokeRadius; s.life = AI.smokeTime;
    this.events.emit('smoke', x, y, z, s.r);
  }

  // ---- damage --------------------------------------------------------------------------------------------------
  hitUnit(u: Unit, base: number, src: DamageSource, dx: number, dz: number): void {
    if (!u.alive) return;
    const side = struckSide(u.yaw, dx, dz);
    let dmg = base;
    if (src === 'cannon' || src === 'wing') dmg *= cannonMultiplier(u.spec, side, this.player.has('pierce'));
    else if (src === 'missile') dmg *= missileMultiplier(u.spec, side);
    if (u.invulnerable) dmg = 0;
    const weak = dmg < base * 0.4;
    if (u.team !== 'friend' && src !== 'enemy') this.events.emit('hit', u.x, u.y + u.mid, u.z, dmg, dmg >= u.hp ? 'kill' : weak ? 'weak' : side === 'rear' && !isInfantry(u.kind) ? 'crit' : 'hit', u.id);
    u.hp -= dmg;
    if (src === 'cannon') u.suppressed = Math.min(3, u.suppressed + 0.35);
    if (src !== 'enemy' && u.team === 'enemy' && dmg > 0) { u.aware = Math.max(u.aware, 1); u.knownX = this.player.x; u.knownY = this.player.y; u.knownZ = this.player.z; u.knownAge = 0; }
    if (u.hp <= 0) this.kill(u, src, dx, dz, side === 'rear');
  }
  kill(u: Unit, src: DamageSource, dx: number, dz: number, rear = false): void {
    if (!u.alive) return;
    u.alive = false; u.hp = 0; u.deadTime = 0;
    const l = Math.hypot(dx, dz) || 1;
    u.hitX = dx / l; u.hitZ = dz / l;
    this.events.emit('kill', u.x, u.y + u.mid, u.z, u.spec.score, u.kind, u.id, u.hitX, 0, u.hitZ);
    if (u.spec.blast > 0) this.queueBlast(0, u.x, u.y + u.mid * 0.7, u.z, u.spec.blast, u.spec.blastDamage, u.kind);
    if (u.team !== 'friend' && src !== 'enemy') {
      const s = this.stats, k = isInfantry(u.kind);
      if (u.team === 'enemy') s.kills++;
      s.score += Math.round(u.spec.score * this.difficulty.score);
      s.byKind[u.kind] = (s.byKind[u.kind] ?? 0) + 1;
      if (rear && !k && src !== 'blast') s.rearKills++;
      if (src === 'blast' && !k) s.chain++;
      if (this.controls.thermal) s.thermalKills++;
      if (this.player.has('killcool')) { this.player.heat *= 0.35; this.player.overheated = false; }
    }
    this.onKill?.(u, src);
  }
  queueBlast(delay: number, x: number, y: number, z: number, r: number, dmg: number, tag: string): void {
    this.blasts.push({ at: this.time + delay, x, y, z, r, dmg, tag });
  }
  private stepBlasts(): void {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i]!;
      if (b.at > this.time) continue;
      this.blasts[i] = this.blasts[this.blasts.length - 1]!; this.blasts.pop();
      this.explode(b.x, b.y, b.z, b.r, b.dmg, b.tag, 'blast');
    }
  }
  /** Area damage. Chain victims detonate a moment later so the player can read the sequence. */
  explode(x: number, y: number, z: number, r: number, dmg: number, tag: string, src: DamageSource, skip = -1): number {
    this.events.emit('explosion', x, y, z, r, tag);
    let struck = 0;
    if (dmg > 0) for (const u of this.units) {
      if (!u.alive || u.id === skip || (src === 'enemy' && u.team !== 'friend')) continue;
      const dx = u.x - x, dy = u.y + u.mid - y, dz = u.z - z;
      const d = Math.max(0, Math.hypot(dx, dy, dz) - Math.min(u.spec.hx, 2.4));
      const f = blastFalloff(d, r);
      if (f <= 0 || (u.team === 'friend' && src !== 'enemy')) continue;
      struck++;
      this.hitUnit(u, dmg * f * (u.kind === 'tank' && src === 'cluster' ? 0.8 : 1), src, dx, dz);
    }
    const p = this.player;
    if (src === 'enemy' || src === 'blast') {
      const f = blastFalloff(Math.max(0, Math.hypot(p.x - x, p.y - y, p.z - z) - 0.6), r);
      if (f > 0 && dmg > 0) this.hurtPlayer((src === 'blast' ? Math.min(26, dmg * 0.22) : dmg) * f, x, y, z, src);
    }
    return struck;
  }

  hurtPlayer(amount: number, fx: number, fy: number, fz: number, src: DamageSource): void {
    const p = this.player;
    if (!p.alive || this.time < p.invulnUntil || amount <= 0) return;
    let dmg = amount * (src === 'crash' ? 1 : this.difficulty.damage);
    if (p.has('plate') && src !== 'crash' && dmg >= UPGRADE_TUNING.plateMin && this.time >= p.plateAt) {
      p.plateAt = this.time + UPGRADE_TUNING.plateRecharge;
      this.events.emit('shield', p.x, p.y, p.z, dmg);
      return;
    }
    const lethal = dmg >= p.hp;
    if (lethal && p.has('laststand') && !p.lastStandUsed) {
      p.lastStandUsed = true; p.hp = Math.max(1, p.spec.hp * 0.2); p.invulnUntil = this.time + UPGRADE_TUNING.laststandInvuln;
      p.flares = Math.max(1, p.flares); p.flareAt = 0; this.controls.flares = true;
      this.events.emit('shield', p.x, p.y, p.z, 99, 'laststand');
      return;
    }
    dmg = Math.min(dmg, p.hp);
    p.hp -= dmg; p.lastHurt = this.time; this.stats.damage += dmg;
    this.events.emit('hurt', p.x, p.y, p.z, dmg, src, -1, fx - p.x, fy - p.y, fz - p.z);
    if (lethal) {
      p.hp = 0; p.alive = false;
      this.events.emit('explosion', p.x, p.y, p.z, 7, 'player');
    }
  }
  /** Makes nearby guided missiles lose their target. */
  breakTracks(): void {
    const p = this.player;
    for (const m of this.projectiles) {
      if (m.active && !m.friendly && m.target === -2 && Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) < UPGRADE_TUNING.evadeRadius) {
        m.lost = true; m.target = -1; this.stats.dodged++;
        this.events.emit('lost-track', m.x, m.y, m.z);
      }
    }
  }

  // ---- per-tick housekeeping -----------------------------------------------------------------------------------
  private passives(dt: number): void {
    const p = this.player, T = UPGRADE_TUNING;
    if (p.has('repair') && this.time - p.lastHurt > T.repairDelay && p.hp < p.spec.hp * T.repairCap) p.hp = Math.min(p.spec.hp * T.repairCap, p.hp + T.repairRate * dt);
    if (p.has('scan') && this.time >= p.scanAt) {
      p.scanAt = this.time + T.scanInterval;
      for (const u of this.units) if (u.alive && u.team === 'enemy' && Math.hypot(u.x - p.x, u.z - p.z) < T.scanRange) u.scanned = T.scanTime;
      this.events.emit('pulse', p.x, p.y, p.z, T.scanRange);
    }
    this.slowmo = Math.max(0, this.slowmo - dt);
    if (p.has('focus') && this.time >= p.focusAt) for (const m of this.projectiles) {
      if (!m.active || m.friendly || m.target !== -2) continue;
      const d = Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z), v = Math.hypot(m.vx, m.vy, m.vz);
      if (d / v < T.focusTrigger) {
        p.focusAt = this.time + T.focusCooldown; this.slowmo = T.focusTime * T.focusScale;
        this.events.emit('slowmo', p.x, p.y, p.z, T.focusTime);
        break;
      }
    }
  }
  get timeScale(): number { return this.slowmo > 0 ? UPGRADE_TUNING.focusScale : 1; }

  private lifetimes(dt: number): void {
    for (const s of this.smoke) if (s.active) { s.life -= dt; s.x += this.windX * dt * 0.4; s.z += this.windZ * dt * 0.4; if (s.life <= 0) s.active = false; }
    for (const f of this.flares) {
      if (!f.active) continue;
      f.px = f.x; f.py = f.y; f.pz = f.z;
      f.vy -= 6 * dt; f.vx *= 1 - dt * 0.8; f.vz *= 1 - dt * 0.8; f.vy *= 1 - dt * 0.6;
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.life -= dt;
      if (f.life <= 0) f.active = false;
    }
    for (const u of this.units) {
      if (!u.active) continue;
      if (u.scanned > 0) u.scanned -= dt;
      if (u.alive) continue;
      u.deadTime += dt;
      if (u.deadTime > (isInfantry(u.kind) || u.kind === 'drone' ? CORPSE_LIFETIME : WRECK_LIFETIME)) u.active = false;
    }
  }
  countAlive(team: Team, pred?: (u: Unit) => boolean): number {
    let n = 0;
    for (const u of this.units) if (u.active && u.alive && u.team === team && (!pred || pred(u))) n++;
    return n;
  }
  get flareLife(): number { return FLARES.life; }
  specOf(kind: UnitKind): typeof UNITS.tank { return UNITS[kind]; }
}
