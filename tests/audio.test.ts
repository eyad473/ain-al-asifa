import { expect, it } from 'vitest';
import { BANK, RATE } from '../src/audio/bank';
const names = Object.keys(BANK), LOOPS = ['rotor', 'tracked', 'wheeled', 'hostileRotor', 'motor', 'wind', 'gale', 'fire', 'pad'];
it.each(names)('%s is finite, audible and within range', (n) => {
  const b = BANK[n]!(); let peak = 0, sum = 0;
  for (const v of b) { if (!Number.isFinite(v)) throw new Error('not finite'); peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  expect(peak).toBeLessThanOrEqual(1); expect(peak).toBeGreaterThan(0.3); expect(Math.sqrt(sum / b.length)).toBeGreaterThan(0.004); expect(b.length / RATE).toBeLessThan(6);
});
it.each(LOOPS)('%s loops without a click', (n) => {
  const b = BANK[n]!(); let step = 0; for (let i = 1; i < b.length; i++) step = Math.max(step, Math.abs(b[i]! - b[i - 1]!));
  expect(Math.abs(b[0]! - b[b.length - 1]!)).toBeLessThanOrEqual(step * 1.2);
});
