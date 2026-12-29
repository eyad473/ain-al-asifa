import { AI } from '../config/combat';
import type { AiState } from '../entities/unit';

export interface MindInput {
  state: AiState;
  stateTime: number;
  aware: number;
  sees: boolean;
  knownAge: number;
  hpFrac: number;
  suppressed: boolean;
  infantry: boolean;
  /** Trucks never fight: they run once they know about the player. */
  timid: boolean;
}

/** Pure transition function of the enemy state machine. */
export function nextState(i: MindInput): AiState {
  const alarmed = i.aware >= 1;
  switch (i.state) {
    case 'patrol':
      if (alarmed) return i.timid ? 'retreat' : 'engage';
      return i.aware > AI.suspicion ? 'suspicious' : 'patrol';
    case 'suspicious':
      if (alarmed) return i.timid ? 'retreat' : 'engage';
      if (i.stateTime > 2.5 && i.aware > AI.suspicion) return 'search';
      return i.aware < 0.1 && i.stateTime > 3 ? 'patrol' : 'suspicious';
    case 'search':
      if (alarmed && i.sees) return i.timid ? 'retreat' : 'engage';
      return i.stateTime > AI.searchTime ? 'patrol' : 'search';
    case 'engage':
      if (i.hpFrac < AI.retreatHp && !i.infantry) return 'retreat';
      if (i.suppressed || (i.hpFrac < AI.coverHp && i.stateTime > 4 && i.stateTime < 9)) return 'cover';
      return i.knownAge > AI.forgetAfter ? 'search' : 'engage';
    case 'cover':
      if (i.hpFrac < AI.retreatHp && !i.infantry) return 'retreat';
      if (i.stateTime < AI.suppressedTime || i.suppressed) return 'cover';
      return i.knownAge > AI.forgetAfter ? 'search' : i.stateTime > (i.infantry ? 5 : 7) ? 'engage' : 'cover';
    case 'retreat':
      if (i.timid) return i.knownAge > 14 ? 'patrol' : 'retreat';
      return i.stateTime > 9 ? (i.knownAge > AI.forgetAfter ? 'search' : 'engage') : 'retreat';
  }
}
