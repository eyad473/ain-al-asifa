import type { UnitKind } from '../config/units';
import { FUEL_TANKS } from '../world/layout';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';
import type { MissionDef, MissionResult, Stage } from './types';

export type SpawnRow = readonly [UnitKind, number, number, number?];

/** What survives a checkpoint restart. */
export interface Checkpoint { stage: number; dead: string[]; time: number; score: number; kills: number; damage: number; wave: number; optionalFailed: [boolean, boolean]; flags: Record<string, number> }

/** Runs one mission: stages, optional goals, the mid-mission twist, checkpoint and outcome. */
export class MissionRunner {
  stageIdx = -1;
  stageTime = 0;
  time = 0;
  wave = 0;
  outcome: 'running' | 'won' | 'lost' = 'running';
  reason = '';
  endAt = 0;
  readonly dead = new Set<string>();
  readonly flags: Record<string, number> = {};
  optionalFailed: [boolean, boolean] = [false, false];
  checkpoint: Checkpoint | null = null;
  /** Radar exposure for stealth, 0..1, or -1 when unused. */
  detect = -1;
  detectedOnce = false;
  marker = { x: 0, y: 0, z: 0, on: false };
  modifier = '';
  private eventDone = false;
  private startX = 0; private startZ = 0;
  private learn = { boost: false, flares: 0, missiles: 0 };

  constructor(readonly def: MissionDef, readonly sim: Sim, from: Checkpoint | null = null) {
    sim.onKill = (u) => { if (u.tag) this.dead.add(u.tag + '#' + u.serial); };
    const s = def.start;
    for (const [x, z] of FUEL_TANKS) sim.spawn('fuel', x, z, 0, 'neutral', 'fuel');
    if (from) {
      this.checkpoint = from;
      this.time = from.time; this.wave = from.wave; this.optionalFailed = [...from.optionalFailed];
      Object.assign(this.flags, from.flags);
      sim.stats.score = from.score; sim.stats.kills = from.kills; sim.stats.damage = from.damage;
      this.eventDone = from.flags.event === 1;
      const r = def.stages[from.stage]!.resume ?? [s[0], s[1], s[2]];
      this.place(r[0], r[1], r[2], s[3]);
      def.setup?.(this);
      this.enter(from.stage, true);
    } else {
      this.place(s[0], s[1], s[2], s[3]);
      def.setup?.(this);
      this.enter(0, false);
    }
  }
  private place(x: number, agl: number, z: number, yaw: number): void {
    const p = this.sim.player;
    p.reset(p.spec, p.upgrades, x, this.sim.world.ground(x, z) + agl, z, yaw);
  }
  get stage(): Stage { return this.def.stages[Math.min(this.stageIdx, this.def.stages.length - 1)]!; }

  private enter(i: number, resumed: boolean): void {
    this.stageIdx = i; this.stageTime = 0;
    const st = this.def.stages[i]!, p = this.sim.player;
    this.startX = p.x; this.startZ = p.z;
    this.learn.boost = false; this.learn.flares = this.sim.stats.flares; this.learn.missiles = this.sim.stats.missiles;
    if (st.checkpoint && !resumed) {
      this.saveCheckpoint(i);
      this.sim.events.emit('checkpoint', p.x, p.y, p.z);
      p.hp = Math.min(p.spec.hp, p.hp + p.spec.hp * 0.35);
    }
    st.enter?.(this);
    this.sim.events.emit('stage', 0, 0, 0, i, st.text);
    if (st.say) this.say(st.say);
  }
  saveCheckpoint(stage: number): void {
    const s = this.sim.stats;
    this.checkpoint = { stage, dead: [], time: this.time, score: s.score, kills: s.kills, damage: s.damage, wave: this.wave, optionalFailed: [...this.optionalFailed], flags: { ...this.flags, event: this.eventDone ? 1 : 0 } };
  }
  say(text: string): void { this.sim.events.emit('say', 0, 0, 0, 0, text); }

  // ---- helpers for mission scripts ------------------------------------------------------------------------------
  group(squad: number, tag: string, rows: readonly SpawnRow[], opts: Partial<Pick<Unit, 'camo' | 'keepRoute' | 'loopRoute' | 'siege'>> & { route?: [number, number][] } = {}): Unit[] {
    return rows.map(([kind, x, z, yaw]) => {
      const u = this.sim.spawn(kind, x, z, yaw ?? 0, 'enemy', tag);
      u.squad = squad;
      if (opts.camo) u.camo = true;
      if (opts.keepRoute) u.keepRoute = true;
      if (opts.siege) u.siege = true;
      if (opts.loopRoute === false) u.loopRoute = false;
      if (opts.route) u.route = opts.route;
      return u;
    });
  }
  alive(tag: string): number { return this.sim.countAlive('enemy', (u) => u.tag === tag); }
  killed(tag: string): number { let n = 0; for (const t of this.dead) if (t.startsWith(tag + '#')) n++; return n; }
  first(tag: string): Unit | undefined { return this.sim.units.find((u) => u.active && u.alive && u.tag === tag); }

  // ---- per tick --------------------------------------------------------------------------------------------------
  step(dt: number): void {
    if (this.outcome !== 'running') return;
    this.time += dt; this.stageTime += dt;
    const { sim, def } = this;
    if (sim.player.boost > 0) this.learn.boost = true;
    this.stage.tick?.(this, dt);
    if (def.event && !this.eventDone && def.event.when(this)) { this.eventDone = true; def.event.run(this); }
    def.optional.forEach((o, i) => {
      if (o.live && !this.optionalFailed[i] && !o.ok(this)) { this.optionalFailed[i] = true; sim.events.emit('objective', 0, 0, 0, 0, o.text); }
    });
    if (sim.tick % 6 === 0) this.updateMarker();
    if (!sim.player.alive) { this.lose('أُسقط الدرون'); return; }
    const why = def.fail?.(this);
    if (why) { this.lose(why); return; }
    if (this.goalMet()) {
      if (this.stageIdx + 1 < def.stages.length) this.enter(this.stageIdx + 1, false);
      else this.win();
    }
  }
  private goalMet(): boolean {
    const g = this.stage.goal, p = this.sim.player;
    switch (g.type) {
      case 'kill': return this.stageTime > 0.5 && (g.count !== undefined ? this.killed(g.tag) >= g.count : this.alive(g.tag) === 0);
      case 'reach': return Math.hypot(p.x - g.x, p.z - g.z) < g.r;
      case 'custom': return g.done(this);
      case 'learn':
        switch (g.lesson) {
          case 'move': return Math.hypot(p.x - this.startX, p.z - this.startZ) > 45;
          case 'climb': return p.agl > 24;
          case 'boost': return this.learn.boost;
          case 'missile': return this.sim.stats.missiles > this.learn.missiles && this.sim.stats.missileHits > 0;
          case 'flares': return this.sim.stats.flares > this.learn.flares;
        }
    }
  }
  progressText(): string {
    const g = this.stage.goal;
    if (g.type === 'custom') return g.progress?.(this) ?? '';
    if (g.type === 'kill') {
      if (g.count !== undefined) return `${Math.min(this.killed(g.tag), g.count)}/${g.count}`;
      const n = this.alive(g.tag);
      return n > 0 ? `المتبقي ${n}` : '';
    }
    if (g.type === 'reach') return `${Math.round(Math.hypot(this.sim.player.x - g.x, this.sim.player.z - g.z))} م`;
    return '';
  }
  private updateMarker(): void {
    const g = this.stage.goal, k = this.marker, p = this.sim.player;
    k.on = false;
    if (g.type === 'reach') { k.x = g.x; k.z = g.z; k.y = this.sim.world.ground(g.x, g.z) + 12; k.on = true; return; }
    if (g.type !== 'kill' || !this.sim.difficulty.markers) return;
    let bd = Infinity;
    for (const u of this.sim.units) {
      if (!u.active || !u.alive || u.tag !== g.tag || (u.camo && !u.seenOnce)) continue;
      const d = Math.hypot(u.x - p.x, u.z - p.z);
      if (d < bd) { bd = d; k.x = u.x; k.y = u.y + u.spec.hy * 2; k.z = u.z; k.on = true; }
    }
  }
  private win(): void { this.outcome = 'won'; this.endAt = this.sim.time; this.sim.events.emit('won'); }
  lose(reason: string): void {
    if (this.outcome !== 'running') return;
    // Holding out past the milestone in the endless mission still counts as a success.
    this.reason = reason; this.endAt = this.sim.time;
    this.outcome = this.def.id === 'endless' && this.wave > 5 ? 'won' : 'lost';
    this.sim.events.emit(this.outcome, 0, 0, 0, 0, reason);
  }
  result(): MissionResult {
    const s = this.sim.stats, won = this.outcome === 'won';
    const opt: [boolean, boolean] = [0, 1].map((i) => won && !this.optionalFailed[i as 0 | 1] && this.def.optional[i as 0 | 1].ok(this)) as [boolean, boolean];
    const acc = s.shots > 0 ? Math.min(1, s.hits / s.shots) : 0;
    const timeBonus = won && this.def.par > 0 ? Math.round(600 * Math.max(0, Math.min(1, (this.def.par * 1.6 - this.time) / (this.def.par * 0.6)))) : 0;
    const score = Math.round(s.score + timeBonus + (won ? 500 + acc * 400 : 0) + (opt[0] ? 300 : 0) + (opt[1] ? 300 : 0));
    return {
      id: this.def.id, won, reason: this.reason, optional: opt, stars: won ? 1 + (opt[0] ? 1 : 0) + (opt[1] ? 1 : 0) : 0,
      score, points: Math.round(score * (won ? 0.32 : 0.12)), time: this.time, accuracy: acc, kills: s.kills, damage: Math.round(s.damage), wave: this.wave, difficulty: this.sim.difficulty.id,
    };
  }
}
