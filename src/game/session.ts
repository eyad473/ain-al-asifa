import type { Resume } from '../core/save';
import { FixedStepper, STEP } from '../core/loop';
import type { Sim } from '../entities/sim';
import { startMission } from '../missions';
import type { MissionRunner } from '../missions/runner';
import type { MissionId } from '../missions/types';
import type { Loadout } from '../missions/index';
import type { World } from '../world/world';

/** One attempt at a mission: the simulation, its script and the clock that drives them. */
export class Session {
  readonly sim: Sim; readonly run: MissionRunner; readonly stepper: FixedStepper;
  /** Hook for the automated pilot in development builds. */
  pilot: ((dt: number) => void) | null = null;
  constructor(world: World, readonly id: MissionId, readonly seed: number, readonly load: Loadout, from: Resume['checkpoint'] | null, /** Score already turned into points by an earlier loss in this run. */ readonly paid = 0) {
    const g = startMission(world, id, seed, load, from); this.sim = g.sim; this.run = g.run;
    this.stepper = new FixedStepper((dt) => { this.pilot?.(dt); this.sim.step(dt); this.run.step(dt); });
  }
  advance(dt: number, slow = 1): number { this.stepper.advance(dt, this.sim.timeScale * slow); return this.stepper.alpha; }
  /** Development helper: runs whole seconds without drawing. */
  skip(sec: number): void { for (let i = 0; i < sec / STEP; i++) { this.pilot?.(STEP); this.sim.step(STEP); this.run.step(STEP); } }
  resume(): Resume | null { const c = this.run.checkpoint; return c ? { id: this.id, seed: this.seed, checkpoint: c, drone: this.load.drone, difficulty: this.load.difficulty } : null; }
}
