import type { SimEvent } from '../core/events';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';
import { type AudioEngine, Loop } from './engine';

const R = Math.random;
const ENGINE_OF: Partial<Record<string, readonly [string, number]>> = { tank: ['tracked', 1], aa: ['tracked', 1.08], boss: ['tracked', 0.7], apc: ['wheeled', 1], truck: ['wheeled', 0.85], drone: ['hostileRotor', 1] };
interface Slot { loop: Loop; name: string; id: number }

/** Turns simulation state and events into sound. */
export class GameAudio {
  private rotor: Loop | null = null; private wind: Loop | null = null; private gale: Loop | null = null;
  private readonly engines: Slot[] = []; private readonly motors: Slot[] = [];
  private scanAt = 0; private alarmAt = 0; private critAt = 0; private lockAt = 0; private hitAt = 0; private impactAt = 0; private shotAt = 0;
  /** Smoothed danger that drives the score. */
  danger = 0; private heat = 0;
  constructor(private readonly a: AudioEngine) {}

  begin(): void {
    if (!this.a.ctx || !this.a.ready || this.rotor) return;
    this.rotor = new Loop(this.a, 'rotor', null); this.wind = new Loop(this.a, 'wind', null); this.gale = new Loop(this.a, 'gale', null);
  }
  end(): void {
    this.rotor?.stop(); this.wind?.stop(); this.gale?.stop(); this.rotor = this.wind = this.gale = null;
    for (const s of [...this.engines, ...this.motors]) s.loop.stop();
    this.engines.length = this.motors.length = 0; this.danger = this.heat = 0;
  }

  event(e: SimEvent, sim: Sim): void {
    const a = this.a, pan = { x: e.x, y: e.y, z: e.z };
    switch (e.type) {
      case 'shot':
        if (e.tag === 'cannon') a.play('gun' + Math.floor(R() * 4), { gain: 0.42 + R() * 0.07, rate: 0.95 + R() * 0.1 + e.v * 0.05, prio: 3 });
        else if (sim.time >= this.shotAt || e.tag === 'wing') { this.shotAt = sim.time + 0.03; const d = a.distance(pan), mg = e.tag === 'rifle' || e.tag === 'drone' || e.tag === 'wing'; a.play(mg ? 'rifle' : 'gun' + Math.floor(R() * 4), { pan, ref: mg ? 14 : 24, gain: e.tag === 'wing' ? 0.3 : 0.75, rate: 0.9 + R() * 0.2, delay: Math.min(0.5, d / 343), cut: 9000 * Math.exp(-d / 130) + 500, prio: 1 }); }
        break;
      case 'explosion': this.boom(e); break;
      case 'launch':
        if (e.tag === 'shell') a.play('cannonBig', { pan, ref: 40, gain: 1, rate: 0.94 + R() * 0.12, prio: 3, delay: Math.min(0.6, a.distance(pan) / 343) });
        else a.play('launch', e.tag === 'missile' ? { gain: 0.6, rate: 0.95 + R() * 0.1, prio: 4 } : { pan, ref: 30, gain: 0.9, prio: 3 });
        break;
      case 'impact': if (sim.time >= this.impactAt) { this.impactAt = sim.time + 0.045; a.play(e.tag === 'metal' ? 'metal' : 'dirt', { pan, ref: 16, gain: 0.5, rate: 0.8 + R() * 0.45, prio: 0 }); } break;
      case 'hit': if (e.tag === 'kill') a.play('killmark', { gain: 0.28, prio: 4 }); else if (sim.time >= this.hitAt) { this.hitAt = sim.time + 0.06; a.play(e.tag === 'weak' ? 'weak' : 'hitmark', { gain: e.tag === 'weak' ? 0.16 : 0.13, rate: e.tag === 'crit' ? 1.3 : 1, prio: 1 }); } break;
      case 'hurt': a.play('hurt', { gain: Math.min(0.9, 0.35 + e.v * 0.03), rate: 0.9 + R() * 0.2, prio: 4 }); this.heat = Math.min(1, this.heat + 0.3); break;
      case 'bump': a.play('hurt', { gain: 0.3, rate: 0.7, prio: 2 }); break;
      case 'flare': a.play('flare', { gain: 0.6, prio: 4 }); break; case 'cluster': a.play('launch', { gain: 0.45, rate: 0.65, prio: 3 }); break;
      case 'boost': a.play('boost', { gain: 0.5, prio: 2 }); break; case 'whiz': a.play('whiz', { pan, ref: 6, gain: 0.7, rate: 0.85 + R() * 0.35, prio: 1 }); break;
      case 'smoke': a.play('smoke', { pan, ref: 16, gain: 0.7 }); break; case 'shield': a.play('shield', { gain: 0.6, prio: 4 }); break; case 'pulse': a.play('pulse', { gain: 0.14 }); break;
      case 'slowmo': a.play('slow', { gain: 0.6, prio: 4 }); break; case 'overheat': a.play('overheat', { gain: 0.34, prio: 4 }); break; case 'empty': a.play('dry', { gain: 0.26, prio: 2 }); break;
      case 'reload': a.play('reload', { gain: 0.15, prio: 2 }); break; case 'locked': a.play('locked', { gain: 0.24, prio: 4 }); break; case 'checkpoint': a.play('checkpoint', { gain: 0.3, prio: 4 }); break;
      case 'say': a.play('radio', { gain: 0.2, prio: 3 }); break; case 'wave': case 'phase': a.play('hit', { gain: 0.8, prio: 4 }); break; case 'telegraph': a.play('tick', { pan, ref: 30, gain: 0.5, rate: 0.8 }); break;
      default: break;
    }
  }
  /** Sound arrives late and dull from far away; close blasts push the score down. */
  private boom(e: SimEvent): void {
    const pan = { x: e.x, y: e.y, z: e.z }, d = this.a.distance(pan), small = e.tag === 'fizzle' || e.tag === 'intercept' || e.tag === 'mini' || e.v < 5;
    const name = small ? 'boom0' : e.v > 11 ? 'boom2' : R() < 0.5 ? 'boom1' : 'boom3';
    this.a.play(name, { pan, ref: 14 + e.v * 3.2, gain: Math.min(1.25, 0.55 + e.v * 0.06), rate: 0.88 + R() * 0.24, delay: Math.min(1.6, d / 343), cut: 13000 * Math.exp(-d / 85) + 260, prio: small ? 2 : 3 });
    if (!small && d < 90) this.a.duckMusic(0.55 * (1 - d / 120), 1.1);
  }

  /** Continuous sounds, once per frame. */
  update(sim: Sim, cockpit: boolean, dt: number, alarms = true): void {
    const a = this.a;
    if (!a.ctx || !a.ready) return;
    this.begin();
    const p = sim.player, v = p.speed, gust = sim.cond.storm;
    this.rotor!.set(p.alive ? (cockpit ? 0.17 : 0.13) * (0.75 + p.load * 0.45) : 0, 0.72 + p.load * 0.42 + v * 0.0055 + (p.boost > 0 ? 0.24 : 0));
    this.wind!.set(0.05 + Math.min(0.2, v * 0.0045) + gust * 0.1, 0.8 + v * 0.012, 0, 0, 0, 0.3); this.gale!.set(gust * (0.15 + 0.07 * Math.sin(sim.time * 0.7)), 0.85 + 0.2 * Math.sin(sim.time * 0.43), 0, 0, 0, 0.4);
    if (sim.time >= this.scanAt || sim.time < this.scanAt - 1) { this.scanAt = sim.time + 0.2; this.assign(sim); }
    for (const s of this.engines) { const u = sim.units[s.id]!, sp = Math.hypot(u.vx, u.vz), base = ENGINE_OF[u.kind]?.[1] ?? 1; s.loop.set(u.alive && u.active ? 0.42 + Math.min(0.4, sp * 0.05) : 0, base * (0.8 + sp * 0.045), u.x, u.y + 1, u.z); }
    for (const s of this.motors) { const m = sim.projectiles[s.id]!; s.loop.set(m.active ? 0.9 : 0, 1.1, m.x, m.y, m.z, 0.03); }
    if (alarms) this.alarms(sim);
    this.score(sim, dt);
  }
  private assign(sim: Sim): void {
    const near: Unit[] = [];
    for (const u of sim.units) if (u.active && u.alive && ENGINE_OF[u.kind] && this.a.distance(u) < 220) near.push(u);
    near.sort((x, y) => this.a.distance(x) - this.a.distance(y));
    this.sync(this.engines, near.slice(0, 5).map((u) => [u.id, ENGINE_OF[u.kind]![0]] as const), 13);
    const inbound: (readonly [number, string])[] = [];
    sim.projectiles.forEach((m, i) => { if (m.active && (m.kind === 'missile' || m.kind === 'sam' || m.kind === 'rocket') && inbound.length < 3 && this.a.distance(m) < 260) inbound.push([i, 'motor']); });
    this.sync(this.motors, inbound, 11);
  }
  private sync(slots: Slot[], want: readonly (readonly [number, string])[], ref: number): void {
    for (let i = slots.length - 1; i >= 0; i--) { const s = slots[i]!; if (!want.some(([id, n]) => id === s.id && n === s.name)) { s.loop.stop(); slots.splice(i, 1); } }
    for (const [id, name] of want) if (!slots.some((s) => s.id === id)) slots.push({ id, name, loop: new Loop(this.a, name, ref) });
  }
  private alarms(sim: Sim): void {
    const p = sim.player, now = sim.time;
    if (!p.alive) return;
    let near = Infinity;
    for (const m of sim.projectiles) if (m.active && !m.friendly && m.target === -2 && !m.lost) near = Math.min(near, Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z));
    if (near < 400 && (now >= this.alarmAt || now < this.alarmAt - 2)) { this.alarmAt = now + Math.max(0.17, Math.min(0.6, near / 300)); this.a.play('incoming', { gain: 0.3, prio: 5 }); }
    if (p.hp < p.spec.hp * 0.25 && (now >= this.critAt || now < this.critAt - 3)) { this.critAt = now + 2.1; this.a.play('critical', { gain: 0.24, prio: 5 }); }
    const l = sim.weapons.lock;
    if (l.target >= 0 && !l.locked && (now >= this.lockAt || now < this.lockAt - 1)) { this.lockAt = now + 0.2 - l.progress * 0.13; this.a.play('tick', { gain: 0.13, rate: 0.85 + l.progress * 0.4, prio: 2 }); }
  }
  private score(sim: Sim, dt: number): void {
    let hot = 0, wary = 0; const p = sim.player;
    for (const u of sim.units) if (u.active && u.alive && u.team === 'enemy') { const d = Math.hypot(u.x - p.x, u.z - p.z); if (u.aware >= 1 && d < 300) hot++; else if (d < 320) wary++; }
    this.heat = Math.max(0, this.heat - dt * 0.12);
    const want = Math.min(1, (hot > 0 ? 0.5 + hot * 0.07 : wary > 0 ? 0.3 : 0.05) + this.heat * 0.4);
    this.danger += (want - this.danger) * (1 - Math.exp(-dt * (want > this.danger ? 1.4 : 0.28)));
  }
}
