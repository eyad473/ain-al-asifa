import { describe } from 'vitest';
import { missionSuite } from './helpers/play';

describe('autopilot', () => { missionSuite(['convoy', 'nighthunt', 'raid']); });
