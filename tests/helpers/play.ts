import { expect, it } from 'vitest';
import { Bot } from '../../src/debug/bot';
import { STEP } from '../../src/core/loop';
import type { DifficultyId } from '../../src/config/player';
import type { UpgradeId } from '../../src/config/upgrades';
import { startMission } from '../../src/missions';
import type { Checkpoint } from '../../src/missions/runner';
import type { MissionId } from '../../src/missions/types';
import { World } from '../../src/world/world';

export const world = new World();
export interface Opts { bot?: boolean; difficulty?: DifficultyId; lives?: number; limit?: number; from?: Checkpoint; upgrades?: UpgradeId[]; drone?: 'light' | 'balanced' | 'heavy' }

export function play(id: MissionId, seed: number, o: Opts = {}) {
  let from: Checkpoint | null = o.from ?? null, deaths = 0, stuck = 0, steps = 0, active = 0;
  const lived: number[] = [], hurt: Record<string, number> = {};
  const t0 = performance.now();
  for (;;) {
    const { sim, run } = startMission(world, id, seed + deaths * 77, { drone: o.drone ?? 'balanced', difficulty: o.difficulty ?? 'normal', upgrades: new Set(o.upgrades ?? []) }, from);
    const bot = o.bot === false ? null : new Bot(run);
    const limit = (o.limit ?? 900) * 60;
    while (run.outcome === 'running' && sim.tick < limit) {
      bot?.step(STEP); sim.step(STEP); run.step(STEP); steps++;
      sim.events.drain((e) => { if (e.type === 'hurt') hurt[e.tag] = Math.round((hurt[e.tag] ?? 0) + e.v); });
      if (sim.tick % 30 === 0) {
        const p = sim.player;
        if (![p.x, p.y, p.z, p.vx, p.hp].every(Number.isFinite)) throw new Error('player NaN');
        if (p.y < world.ground(p.x, p.z) - 0.5) throw new Error('player under terrain');
        for (const u of sim.units) if (u.active && ![u.x, u.y, u.z, u.yaw, u.hp, u.turret].every(Number.isFinite)) throw new Error(`NaN in ${u.kind}`);
      }
    }
    stuck += sim.stuckResolved; active += sim.time; lived.push(Math.round(sim.time));
    if (run.outcome === 'lost' && deaths < (o.lives ?? 0)) { deaths++; from = run.checkpoint; continue; }
    return { id, seed, outcome: run.outcome, reason: run.reason, played: Math.round(active), stage: run.stageIdx, deaths, stuck, stars: run.result().stars, points: run.result().points, ms: +((performance.now() - t0) / steps).toFixed(3), wave: run.wave, lived, hurt };
  }
}
export const log = (r: object): void => { process.stdout.write(JSON.stringify(r) + '\n'); };

export function missionSuite(ids: readonly MissionId[]): void {
  for (const id of ids) {
    it(`wins ${id} on several seeds`, () => {
      for (const seed of [11, 22, 33]) {
        // By the seventh mission a player has earned about 8000 points; three upgrades (4000) is a modest build.
        const upgrades: UpgradeId[] = id === 'citadel' ? ['evade', 'plate', 'repair'] : [];
        const r = play(id, seed, { lives: 6, limit: id === 'endless' ? 1500 : 900, upgrades });
        log(r);
        expect(r.outcome).toBe('won');
      }
    });
    it(`can lose ${id}`, () => {
      // Training and the night hunt leave an idle pilot alone, so start those at their fight.
      const from: Checkpoint | undefined = id === 'takeoff' || id === 'nighthunt' ? { stage: id === 'takeoff' ? 6 : 1, dead: [], time: 0, score: 0, kills: 0, damage: 0, wave: 0, optionalFailed: [false, false], flags: {} } : undefined;
      const r = play(id, 5, { bot: false, difficulty: 'real', drone: 'light', limit: 900, ...(from ? { from } : {}) });
      log(r);
      expect(r.outcome).toBe('lost');
    });
  }
}
