import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS } from '../src/config/settings';
import { freshSave, normalize, SAVE_KEY, SAVE_VERSION, SaveStore } from '../src/core/save';
import { makeStorage } from '../src/core/storage';
import { Stats } from '../src/entities/sim';
import { isUnlocked, record } from '../src/missions/progress';
import type { MissionResult } from '../src/missions/types';

const fake = (init: Record<string, string> = {}, over: Partial<Storage> = {}): Storage => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0, ...over } as Storage;
};
const result = (o: Partial<MissionResult> = {}): MissionResult => ({ id: 'takeoff', won: true, reason: '', stars: 2, optional: [true, false], score: 1000, points: 320, time: 200, accuracy: 0.4, kills: 6, damage: 30, wave: 0, difficulty: 'normal', ...o });

describe('save', () => {
  it('round-trips progress through storage', () => {
    const kv = makeStorage(() => fake()), a = new SaveStore(kv);
    a.data.points = 777; a.data.upgrades = ['pierce', 'dual']; a.data.settings.keys.fire = 'KeyJ'; a.write();
    const b = new SaveStore(kv);
    expect(b.data).toEqual(a.data);
  });
  it('migrates a version 1 save step by step', () => {
    const s = normalize({ version: 1, credits: 450, stars: { takeoff: 3, convoy: 1 }, volume: 0.3 });
    expect(s.version).toBe(SAVE_VERSION); expect(s.points).toBe(450);
    expect(s.missions.takeoff).toMatchObject({ won: true, stars: 3 }); expect(isUnlocked(s, 'nighthunt')).toBe(true);
    expect(s.settings.sfx).toBe(0.3); expect(s.settings.quality).toBe('auto');
  });
  it('migrates version 2 settings', () => {
    const s = normalize({ version: 2, points: 5, missions: {}, settings: { quality: 0, touchScale: 1.2, music: 0.1 } });
    expect(s.settings.quality).toBe('low'); expect(s.settings.touch.missile.size).toBeCloseTo(81.6); expect(s.settings.music).toBe(0.1);
  });
  it('repairs bad fields without losing good ones', () => {
    const s = normalize({ version: 3, points: 'x', upgrades: ['dual', 'evade', 'nope'], drone: 'tank', missions: { convoy: { won: true, stars: 99 }, fake: {} }, settings: { sfx: 9, keys: { fire: 4 } }, resume: { id: 'convoy' } });
    expect(s.points).toBe(0); expect(s.upgrades).toEqual(['evade']); expect(s.drone).toBe('balanced'); expect(s.missions).toEqual({ convoy: expect.objectContaining({ stars: 3 }) });
    expect(s.settings.sfx).toBe(1); expect(s.settings.keys).toEqual(DEFAULT_KEYS); expect(s.resume).toBeNull();
  });
  it('falls back to the backup when the main copy is corrupt', () => {
    const good = freshSave(); good.points = 42;
    const s = new SaveStore(makeStorage(() => fake({ [SAVE_KEY]: '{"version":3,"poi', [SAVE_KEY + '.bak']: JSON.stringify(good) })));
    expect(s.data.points).toBe(42);
  });
  it.each(['null', '[]', '7', '', '{"version":999}'])('starts fresh from %j', (text) => {
    expect(new SaveStore(makeStorage(() => fake({ [SAVE_KEY]: text }))).data).toEqual(freshSave());
  });
  it('keeps working when storage is blocked or full', () => {
    const blocked = new SaveStore(makeStorage(() => { throw new Error('denied'); }));
    expect(blocked.persistent).toBe(false); blocked.data.points = 3; expect(blocked.write()).toBe(false);
    let n = 0;
    const full = new SaveStore(makeStorage(() => fake({}, { setItem: () => { if (n++ > 0) throw new Error('quota'); } })));
    expect(full.persistent).toBe(false); full.write(); expect(full.data.points).toBe(0);
  });
});
describe('progress', () => {
  it('unlocks in order, keeps the best score and never lowers stars', () => {
    const s = freshSave();
    expect(isUnlocked(s, 'convoy')).toBe(false);
    expect(record(s, result(), new Stats(), false).unlocked).toBe('convoy');
    const again = record(s, result({ stars: 1, score: 400, time: 300 }), new Stats(), false);
    expect(again.best).toBe(false); expect(s.missions.takeoff).toMatchObject({ stars: 2, score: 1000, time: 200, plays: 2 }); expect(s.points).toBe(640);
  });
  it('gives each medal once and clears the resume point', () => {
    const s = freshSave(), st = new Stats(); st.chain = 3;
    s.resume = { id: 'takeoff', seed: 1, drone: 'light', difficulty: 'easy', checkpoint: { stage: 1, dead: [], time: 1, score: 1, kills: 1, damage: 0, wave: 0, optionalFailed: [false, false], flags: {} } };
    expect(normalize(JSON.parse(JSON.stringify(s))).resume).toEqual(s.resume);
    expect(record(s, result({ damage: 0 }), st, false).medals.map((m) => m.id)).toEqual(['wings', 'untouched', 'chain']);
    expect(record(s, result({ damage: 0 }), st, false).medals).toEqual([]); expect(s.resume).toBeNull();
  });
  it('a loss earns points but unlocks nothing', () => {
    const s = freshSave(); expect(record(s, result({ won: false, stars: 0, points: 60 }), new Stats(), false).unlocked).toBeNull();
    expect(s.points).toBe(60); expect(isUnlocked(s, 'convoy')).toBe(false);
  });
});
