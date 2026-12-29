import type { TimeOfDay } from '../config/conditions';
import type { MissionRunner } from './runner';

export type MissionId = 'takeoff' | 'convoy' | 'nighthunt' | 'umbrella' | 'stormeye' | 'raid' | 'citadel' | 'endless';
export type Lesson = 'move' | 'climb' | 'boost' | 'missile' | 'flares';
export type Goal =
  | { type: 'kill'; tag: string; count?: number }
  | { type: 'reach'; x: number; z: number; r: number }
  | { type: 'learn'; lesson: Lesson }
  | { type: 'custom'; done: (m: MissionRunner) => boolean; progress?: (m: MissionRunner) => string };

export interface Stage {
  text: string;
  goal: Goal;
  enter?: (m: MissionRunner) => void;
  tick?: (m: MissionRunner, dt: number) => void;
  say?: string;
  /** Death after reaching this stage resumes here. */
  checkpoint?: boolean;
  /** Player position when resuming at this stage. */
  resume?: readonly [number, number, number];
  /** Areas to show on the map when targets are hidden. */
  zones?: readonly (readonly [number, number, number])[];
}
export interface Optional { text: string; ok: (m: MissionRunner) => boolean; live?: boolean }
export interface MissionDef {
  id: MissionId; index: number; name: string; brief: string; tip: string;
  tod: TimeOfDay;
  start: readonly [number, number, number, number];
  setup?: (m: MissionRunner) => void;
  stages: readonly Stage[];
  optional: readonly [Optional, Optional];
  event?: { when: (m: MissionRunner) => boolean; run: (m: MissionRunner) => void };
  /** Returns a reason once the mission can no longer be won. */
  fail?: (m: MissionRunner) => string | null;
  /** Seconds that earn a full time bonus. */
  par: number;
}
export interface MissionResult {
  id: MissionId; won: boolean; reason: string; stars: number; optional: [boolean, boolean];
  score: number; points: number; time: number; accuracy: number; kills: number; damage: number; wave: number; difficulty: string;
}
