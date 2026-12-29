import { DIFFICULTIES, DRONES, type DifficultyId, type DroneId } from '../config/player';
import { CONDITIONS } from '../config/conditions';
import type { UpgradeId } from '../config/upgrades';
import { Sim } from '../entities/sim';
import type { World } from '../world/world';
import { CONVOY, NIGHTHUNT, TAKEOFF, UMBRELLA } from './early';
import { ENDLESS } from './endless';
import { CITADEL, RAID, STORMEYE } from './late';
import { type Checkpoint, MissionRunner } from './runner';
import type { MissionDef, MissionId } from './types';

export const MISSIONS: readonly MissionDef[] = [TAKEOFF, CONVOY, NIGHTHUNT, UMBRELLA, STORMEYE, RAID, CITADEL, ENDLESS];
export const missionById = (id: MissionId): MissionDef => MISSIONS.find((m) => m.id === id)!;

export interface Loadout { drone: DroneId; difficulty: DifficultyId; upgrades: ReadonlySet<UpgradeId> }
export function startMission(world: World, id: MissionId, seed: number, load: Loadout, from: Checkpoint | null = null): { sim: Sim; run: MissionRunner } {
  const def = missionById(id);
  const sim = new Sim({ world, seed, difficulty: DIFFICULTIES[load.difficulty], drone: DRONES[load.drone], upgrades: load.upgrades, conditions: CONDITIONS[def.tod] });
  return { sim, run: new MissionRunner(def, sim, from) };
}
