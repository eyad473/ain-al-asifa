import { CANNON, MISSILE } from '../config/combat';
import { isInfantry } from '../config/units';
import { clamp, wrapAngle, yawTo } from '../core/math';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';
import type { MissionRunner } from '../missions/runner';

/** Development autopilot. Uses only the same controls a human has; reads the simulation directly to pick targets. */
export class Bot {
  private target = -1;
  private retarget = 0;
  private wander = 0;
  private evadeUntil = 0;
  private reactAt = 0;
  constructor(private readonly run: MissionRunner, private readonly skill = 0.55) {}

  step(dt: number): void {
    const sim = this.run.sim, p = sim.player, c = sim.controls, g = this.run.stage.goal;
    if (!p.alive) return;
    this.wander += dt;
    c.fire = false; c.thermal = sim.cond.sight < 0.6; c.chase = false;
    const stealth = this.run.detect >= 0 && !this.run.detectedOnce && this.run.stageIdx < 2;
    if (sim.time >= this.retarget || this.target < 0 || !sim.units[this.target]!.alive) {
      this.retarget = sim.time + 2.5; this.reactAt = sim.time + 1.1 - this.skill * 0.6; this.target = this.pick(sim, stealth);
    }
    this.defend(sim);
    const u = this.target >= 0 ? sim.units[this.target]! : null;
    if (g.type === 'learn') this.lesson(sim, g.lesson);
    const reach = g.type === 'reach' ? g : null;
    const zone = !u && !reach ? this.run.stage.zones?.[Math.floor(this.wander / 14) % (this.run.stage.zones.length || 1)] : undefined;
    if (reach && (stealth || !u || this.dist(sim, u) > 150)) this.goTo(sim, reach.x, reach.z, stealth ? 8 : 24, dt);
    else if (u) this.fight(sim, u, stealth, dt);
    else if (zone) this.goTo(sim, zone[0], zone[1], 40, dt);
    else if (g.type !== 'learn') { c.mx = 0; c.mz = 0; c.up = clamp((30 - p.agl) * 0.1, -1, 1); }
  }
  private dist(sim: Sim, u: Unit): number { return Math.hypot(u.x - sim.player.x, u.y - sim.player.y, u.z - sim.player.z); }

  private pick(sim: Sim, stealth: boolean): number {
    const g = this.run.stage.goal, tag = g.type === 'kill' ? g.tag : '';
    let best = -1, bs = Infinity;
    for (const u of sim.units) {
      if (!u.active || !u.alive || u.team !== 'enemy' || u.invulnerable) continue;
      const d = this.dist(sim, u);
      let s = d;
      if (tag && u.tag === tag) s -= 220;
      if (u.siege) s -= 80;
      if (g.type === 'custom' && u.kind === 'aa') s -= 150;
      if (u.aware >= 1 && d < 160) s -= 120;
      if (stealth && u.tag !== 'radar' && d > 70) continue;
      if (g.type === 'reach' && d > 160) continue;
      if (u.camo && d > 330) s += 60;
      if (s < bs) { bs = s; best = u.id; }
    }
    return best;
  }
  private aimAt(sim: Sim, x: number, y: number, z: number, dt: number): number {
    const p = sim.player, c = sim.controls, rate = 3.2 * this.skill * dt;
    const ey = wrapAngle(yawTo(x - p.x, z - p.z) - p.yaw), ep = Math.atan2(y - p.y, Math.hypot(x - p.x, z - p.z)) - p.pitch;
    c.dyaw = clamp(ey, -rate, rate); c.dpitch = clamp(ep, -rate, rate);
    return Math.hypot(ey, ep);
  }
  private safeAlt(sim: Sim, want: number): number {
    const p = sim.player, l = Math.hypot(p.vx, p.vz) || 1;
    let need = want - p.agl;
    for (const t of [0.6, 1.3, 2.2]) {
      const g = sim.world.ground(p.x + p.vx * t + (p.vx / l) * 6, p.z + p.vz * t + (p.vz / l) * 6);
      need = Math.max(need, g + want * 0.8 - p.y);
    }
    return clamp(need * 0.16, -1, 1);
  }
  private goTo(sim: Sim, x: number, z: number, alt: number, dt: number): void {
    const p = sim.player, c = sim.controls;
    const e = this.aimAt(sim, x, p.y, z, dt);
    c.mz = e < 0.9 ? 1 : 0.2; c.mx = 0; c.up = this.safeAlt(sim, alt);
  }
  private fight(sim: Sim, u: Unit, stealth: boolean, dt: number): void {
    const p = sim.player, c = sim.controls, d = this.dist(sim, u), armored = !isInfantry(u.kind) && (u.kind !== 'target' || u.tag === 'dummy');
    const want = u.kind === 'boss' || u.kind === 'pod' ? 80 : armored ? 85 : 55;
    const lead = d / CANNON.speed, wob = d * 0.022 * (1 - this.skill);
    const err = this.aimAt(sim, u.x + u.vx * lead + wob * Math.sin(this.wander * 1.9), u.y + u.mid + wob * 0.6 * Math.sin(this.wander * 2.7), u.z + u.vz * lead + wob * Math.cos(this.wander * 1.6), dt);
    const orbit = Math.sin(this.wander * 0.45) > 0 ? 1 : -1;
    c.mz = clamp((d - want) / 25, -1, 1); c.mx = d < want * 2 ? orbit * 0.95 : 0.15 * orbit;
    const see = sim.world.clearLine(p.x, p.y, p.z, u.x, u.y + u.spec.hy * 1.7, u.z);
    const alt = stealth && d > 260 ? 9 : see ? (u.kind === 'drone' ? 30 : 27) : 48;
    c.up = this.safeAlt(sim, stealth ? Math.min(alt, d > 200 ? 9 : 26) : alt);
    if ((stealth && d > 200) || sim.time < this.reactAt) return;
    if (see && d < 230 && err < 0.05 + u.spec.hx / d) c.fire = !(p.heat > 0.88 && !p.overheated) && !p.overheated;
    if (armored && see && sim.weapons.lock.locked && sim.weapons.lock.target === u.id && d < MISSILE.lockRange * 0.8 && this.wander % 1 < dt * 2) c.missile = true;
    const w = sim.weapons;
    if (p.clusters > 0 && Math.hypot(w.clusterX - u.x, w.clusterZ - u.z) < 9 && armored && p.agl > 9) c.cluster = true;
  }
  private defend(sim: Sim): void {
    const p = sim.player, c = sim.controls;
    for (const m of sim.projectiles) {
      if (!m.active || m.friendly || (m.kind !== 'sam' && m.kind !== 'shell' && m.kind !== 'rocket')) continue;
      const d = Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z);
      if (m.kind === 'sam' && m.target === -2 && d < 85 && this.skill > 0.6) c.flares = true;
      const closing = ((p.x - m.x) * m.vx + (p.y - m.y) * m.vy + (p.z - m.z) * m.vz) / (d || 1);
      if (d < 55 && closing > 20 && sim.time > this.evadeUntil) { c.boost = true; this.evadeUntil = sim.time + 1; }
    }
  }
  private lesson(sim: Sim, l: string): void {
    const c = sim.controls;
    c.mz = l === 'move' ? 1 : 0; c.up = l === 'climb' ? 1 : this.safeAlt(sim, 26);
    if (l === 'boost') c.boost = true;
    if (l === 'flares') c.flares = true;
  }
}
