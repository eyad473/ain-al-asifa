import { describe, expect, it } from 'vitest';
import { nextState, type MindInput } from '../src/ai/fsm';
import { damageStage, blastFalloff, cannonMultiplier, missileMultiplier, struckSide } from '../src/combat/damage';
import { chooseDecoy } from '../src/combat/flares';
import { type LockCandidate, LockTracker } from '../src/combat/lock';
import { UNITS } from '../src/config/units';
import { FLARES, MISSILE } from '../src/config/combat';
import { EventQueue } from '../src/core/events';
import { FixedStepper, STEP } from '../src/core/loop';
import { Rng } from '../src/core/rng';
import { Flare, Projectile } from '../src/entities/projectile';
import { composeWave } from '../src/missions/endless';

describe('damage', () => {
  it('knows which face was struck', () => {
    // Yaw 0 faces -Z: a shot travelling -Z comes from behind.
    expect(struckSide(0, 0, -1)).toBe('rear');
    expect(struckSide(0, 0, 1)).toBe('front');
    expect(struckSide(0, 1, 0)).toBe('side');
    expect(struckSide(Math.PI, 0, 1)).toBe('rear');
  });
  it('rewards flanking a tank', () => {
    const t = UNITS.tank;
    expect(cannonMultiplier(t, 'rear', false)).toBeGreaterThan(cannonMultiplier(t, 'front', false) * 4);
    expect(cannonMultiplier(t, 'side', true)).toBe(t.side * 2);
    expect(missileMultiplier(t, 'rear')).toBeGreaterThan(1.5);
    expect(missileMultiplier(t, 'front')).toBe(1);
  });
  it('fades blasts with distance and stages damage', () => {
    expect(blastFalloff(0, 10)).toBe(1);
    expect(blastFalloff(9.9, 10)).toBeCloseTo(0.2575, 2);
    expect(blastFalloff(10, 10)).toBe(0);
    expect([100, 70, 40, 10].map((h) => damageStage(h, 100))).toEqual([0, 1, 2, 3]);
  });
});

const cand = (id: number, angle: number, visible = true): LockCandidate => ({ id, angle, dist: 100, visible });
describe('lock', () => {
  it('completes after holding the target, once', () => {
    const l = new LockTracker();
    let done = 0;
    for (let t = 0; t < MISSILE.lockTime + 0.5; t += STEP) if (l.update([cand(3, 0.02)], 1, STEP, false, false)) done++;
    expect(l.locked).toBe(true);
    expect(l.target).toBe(3);
    expect(done).toBe(1);
  });
  it('drops quickly without the sticky upgrade and slowly with it', () => {
    for (const sticky of [false, true]) {
      const l = new LockTracker();
      for (let i = 0; i < 90; i++) l.update([cand(1, 0.02)], 1, STEP, sticky, false);
      for (let i = 0; i < 40; i++) l.update([cand(1, 0.02, false)], 1, STEP, sticky, false);
      expect(l.locked).toBe(sticky);
    }
  });
  it('restarts when switching and tracks two targets with dual lock', () => {
    const l = new LockTracker();
    for (let i = 0; i < 90; i++) l.update([cand(1, 0.02), cand(2, 0.08)], 2, STEP, false, true);
    expect(l.locked && l.secondLocked && l.second === 2).toBe(true);
    l.update([cand(1, 0.14), cand(2, 0.01)], 2, STEP, false, false);
    expect(l.target).toBe(2);
    expect(l.locked).toBe(false);
  });
});

describe('flares', () => {
  const setup = () => { const f = new Flare(); f.active = true; const m = new Projectile(); m.active = true; return { f, m }; };
  it('decoys most missiles in range, rolling once per volley', () => {
    let n = 0;
    const rng = new Rng(4);
    for (let i = 0; i < 1000; i++) { const { f, m } = setup(); if (chooseDecoy(m, [f], 1, rng) === 0) n++; }
    expect(n / 1000).toBeCloseTo(FLARES.decoyChance, 1);
    const { f, m } = setup();
    m.decoyRolled = 1;
    expect(chooseDecoy(m, [f], 1, rng)).toBe(-1);
  });
  it('ignores distant flares', () => {
    const { f, m } = setup();
    f.x = FLARES.radius + 1;
    expect(chooseDecoy(m, [f], 1, new Rng(1))).toBe(-1);
  });
});

describe('enemy state machine', () => {
  const base: MindInput = { state: 'patrol', stateTime: 0, aware: 0, sees: false, knownAge: 0, hpFrac: 1, suppressed: false, infantry: true, timid: false };
  const s = (p: Partial<MindInput>) => nextState({ ...base, ...p });
  it('escalates patrol to suspicion to combat', () => {
    expect(s({ aware: 0.2 })).toBe('patrol');
    expect(s({ aware: 0.5 })).toBe('suspicious');
    expect(s({ state: 'suspicious', stateTime: 3, aware: 0.6 })).toBe('search');
    expect(s({ aware: 1 })).toBe('engage');
    expect(s({ aware: 1, timid: true })).toBe('retreat');
  });
  it('forgets, takes cover and withdraws', () => {
    expect(s({ state: 'engage', knownAge: 20 })).toBe('search');
    expect(s({ state: 'engage', suppressed: true })).toBe('cover');
    expect(s({ state: 'engage', hpFrac: 0.2, infantry: false })).toBe('retreat');
    expect(s({ state: 'cover', stateTime: 6 })).toBe('engage');
    expect(s({ state: 'search', stateTime: 20 })).toBe('patrol');
  });
});

describe('core', () => {
  it('steps at a fixed rate and never spirals', () => {
    let n = 0;
    const f = new FixedStepper(() => n++);
    for (let i = 0; i < 144; i++) f.advance(1 / 144);
    expect(n).toBeGreaterThanOrEqual(59);
    expect(n).toBeLessThanOrEqual(60);
    n = 0; f.advance(5);
    expect(n).toBeLessThanOrEqual(5);
  });
  it('keeps the newest events when the ring overflows', () => {
    const q = new EventQueue(4);
    for (let i = 0; i < 6; i++) q.emit('say', i);
    const seen: number[] = [];
    q.drain((e) => seen.push(e.x));
    expect(seen).toEqual([2, 3, 4, 5]);
  });
  it('grows endless waves within limits', () => {
    const r = new Rng(9);
    for (let n = 1; n < 30; n++) {
      const w = composeWave(n, () => r.next());
      expect(w.length).toBeGreaterThan(1);
      expect(w.length).toBeLessThanOrEqual(24);
      if (n < 5) expect(w).not.toContain('aa');
    }
  });
});
