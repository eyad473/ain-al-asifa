import { expect, it } from 'vitest';
import { Governor, guessQuality } from '../src/render/governor';
it('drops resolution, then shadows, particles and plants, and recovers in reverse', () => {
  const g = new Governor(0.6), order: string[] = []; let last = { ...g.dials };
  const run = (dt: number, sec: number): void => { for (let t = 0; t < sec; t += dt) if (g.frame(dt)) { const d = g.dials; order.push(d.scale !== last.scale ? 'scale' : d.shadows !== last.shadows ? 'shadows' : d.particles !== last.particles ? 'particles' : 'plants'); last = { ...d }; } };
  run(1 / 24, 40); expect([...new Set(order)]).toEqual(['scale', 'shadows', 'particles', 'plants']); expect(g.dials.scale).toBeCloseTo(0.6); expect(g.dials.shadows).toBe(false);
  order.length = 0; run(1 / 90, 200); expect([...new Set(order)]).toEqual(['plants', 'particles', 'shadows', 'scale']); expect(g.dials.scale).toBe(1);
});
it('leaves a steady 60 fps alone and ignores stalls', () => { const g = new Governor(0.6); for (let i = 0; i < 3000; i++) expect(g.frame(i % 100 === 0 ? 0.5 : 1 / 60)).toBe(false); });
it('guesses quality', () => { expect(guessQuality('ANGLE (SwiftShader)', false, 8, 8)).toBe('low'); expect(guessQuality('Mali-G52', true, 4, 8)).toBe('low'); expect(guessQuality('Apple GPU', true, 8, 8)).toBe('medium'); expect(guessQuality('NVIDIA RTX', false, 16, 12)).toBe('high'); });
