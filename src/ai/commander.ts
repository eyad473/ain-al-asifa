import { isInfantry } from '../config/units';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';

const MAX_SQUADS = 48;
const spotter = new Int32Array(MAX_SQUADS);
const flankers = new Int32Array(MAX_SQUADS);
const covers = new Int32Array(MAX_SQUADS);
const members = new Int32Array(MAX_SQUADS);

/** Squad leader logic: spread sightings by radio, then give each member a job. Runs twice a second. */
export function commandSquads(sim: Sim, dt: number): void {
  spotter.fill(-1); flankers.fill(0); covers.fill(0); members.fill(0);
  for (const u of sim.units) {
    if (!u.alive || !u.active || u.squad < 0) continue;
    members[u.squad]!++;
    const s = spotter[u.squad]!;
    if (u.knownAge < 1.5 && u.aware >= 1 && (s < 0 || sim.units[s]!.knownAge > u.knownAge)) spotter[u.squad] = u.id;
  }
  for (const u of sim.units) {
    if (!u.alive || !u.active || u.squad < 0) continue;
    const s = spotter[u.squad]!;
    if (s >= 0 && s !== u.id) {
      const o = sim.units[s]!;
      // The report takes a moment to arrive, and it is only as good as the spotter's memory.
      u.aware = Math.min(1.1, u.aware + dt * 0.9 * sim.difficulty.reaction);
      if (u.knownAge > o.knownAge) { u.knownX = o.knownX; u.knownY = o.knownY; u.knownZ = o.knownZ; u.knownAge = o.knownAge + 0.5; }
    }
    if (u.state !== 'engage') { if (u.state === 'patrol') u.role = 'none'; continue; }
    assign(u, members[u.squad]!);
  }
}
function assign(u: Unit, size: number): void {
  const q = u.squad;
  if (u.kind === 'aa' || u.kind === 'truck' || u.kind === 'boss') { u.role = 'pin'; return; }
  if (isInfantry(u.kind)) {
    if (covers[q]! * 2 <= size || u.kind === 'rocket') { u.role = 'cover'; covers[q]!++; }
    else if (flankers[q]! * 4 < size) { u.role = 'flank'; flankers[q]!++; }
    else u.role = 'pin';
    return;
  }
  if (flankers[q]! * 3 < size - 1 && (u.kind === 'apc' || u.role === 'flank')) { u.role = 'flank'; flankers[q]!++; }
  else u.role = 'pin';
}
export const COMMAND_INTERVAL = 0.5;
export const alertAll = (sim: Sim, radius: number, x: number, z: number): void => {
  for (const u of sim.units) {
    if (!u.alive || u.team !== 'enemy' || Math.hypot(u.x - x, u.z - z) > radius) continue;
    u.aware = 1.1; u.knownX = sim.player.x; u.knownY = sim.player.y; u.knownZ = sim.player.z; u.knownAge = 0;
  }
};
