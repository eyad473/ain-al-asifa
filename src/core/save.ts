import { DIFFICULTIES, DRONES, type DifficultyId, type DroneId } from '../config/player';
import { ACTIONS, type Action, DEFAULT_KEYS, DEFAULT_TOUCH, defaultSettings, type Settings, TOUCH_SIZE, type TouchButton } from '../config/settings';
import type { UnitKind } from '../config/units';
import { UNITS } from '../config/units';
import { UPGRADES, type UpgradeId } from '../config/upgrades';
import type { Checkpoint } from '../missions/runner';
import type { MissionId } from '../missions/types';
import type { KeyValue } from './storage';

export const SAVE_KEY = 'ain-al-asifa';
export const SAVE_VERSION = 3;
export const MISSION_ORDER: readonly MissionId[] = ['takeoff', 'convoy', 'nighthunt', 'umbrella', 'stormeye', 'raid', 'citadel', 'endless'];

export interface MissionRecord { won: boolean; stars: number; score: number; time: number; wave: number; plays: number; difficulty: DifficultyId }
export interface LifeStats { missions: number; wins: number; kills: number; shots: number; hits: number; missiles: number; missileHits: number; seconds: number; dodged: number; byKind: Partial<Record<UnitKind, number>> }
export interface Resume { id: MissionId; checkpoint: Checkpoint; seed: number; drone: DroneId; difficulty: DifficultyId }
export interface SaveData {
  version: number;
  points: number;
  upgrades: UpgradeId[];
  drone: DroneId; difficulty: DifficultyId;
  missions: Partial<Record<MissionId, MissionRecord>>;
  medals: string[];
  stats: LifeStats;
  resume: Resume | null;
  settings: Settings;
}
export const freshSave = (reducedMotion = false): SaveData => ({
  version: SAVE_VERSION, points: 0, upgrades: [], drone: 'balanced', difficulty: 'normal', missions: {}, medals: [],
  stats: { missions: 0, wins: 0, kills: 0, shots: 0, hits: 0, missiles: 0, missileHits: 0, seconds: 0, dodged: 0, byKind: {} }, resume: null, settings: defaultSettings(reducedMotion),
});

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {});
const num = (v: unknown, d: number, lo = 0, hi = 1e9): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

/** Each step lifts a save by one version. Old shapes are described where they are read. */
const MIGRATIONS: Record<number, (s: Raw) => Raw> = {
  // v1 kept { stars: {mission: n}, credits, volume }.
  1: (s) => ({
    ...s, version: 2, points: s.credits, missions: Object.fromEntries(Object.entries(obj(s.stars)).map(([id, n]) => [id, { won: num(n, 0) > 0, stars: n }])),
    settings: { ...obj(s.settings), sfx: s.volume, music: s.volume },
  }),
  // v2 stored touch sizes as one global scale and quality as a number.
  2: (s) => {
    const set = obj(s.settings), q = (['low', 'medium', 'high'] as const)[num(set.quality, -1, -1, 2)] ?? 'auto', k = num(set.touchScale, 1, 0.6, 1.6);
    return { ...s, version: 3, settings: { ...set, quality: q, touch: Object.fromEntries(Object.entries(DEFAULT_TOUCH).map(([id, t]) => [id, { ...t, size: t.size * k }])) } };
  },
};

/** Accepts anything, returns a valid save: every field is checked on its own so one bad value cannot take the rest down. */
export function normalize(input: unknown, reducedMotion = false): SaveData {
  let raw = obj(input);
  const base = freshSave(reducedMotion);
  let v = num(raw.version, raw.credits !== undefined ? 1 : SAVE_VERSION, 1, 999);
  if (v > SAVE_VERSION) return base;
  while (v < SAVE_VERSION) { const up = MIGRATIONS[v]; if (!up) return base; raw = up(raw); v++; }
  const ids = Object.keys(DIFFICULTIES) as DifficultyId[], drones = Object.keys(DRONES) as DroneId[];
  const missions: SaveData['missions'] = {}, rm = obj(raw.missions);
  for (const id of MISSION_ORDER) {
    if (!rm[id]) continue;
    const m = obj(rm[id]);
    missions[id] = { won: bool(m.won, false), stars: Math.round(num(m.stars, 0, 0, 3)), score: num(m.score, 0), time: num(m.time, 0), wave: num(m.wave, 0), plays: num(m.plays, 1), difficulty: oneOf(m.difficulty, ids, 'normal') };
  }
  // Upgrades stay only if the tiers below them are present.
  const want = new Set(Array.isArray(raw.upgrades) ? raw.upgrades : []), upgrades: UpgradeId[] = [], owned = new Set<UpgradeId>();
  for (const u of UPGRADES) if (want.has(u.id) && UPGRADES.every((o) => o.branch !== u.branch || o.tier >= u.tier || owned.has(o.id))) { owned.add(u.id); upgrades.push(u.id); }
  const st = obj(raw.stats), stats = base.stats, bk = obj(st.byKind);
  for (const k of ['missions', 'wins', 'kills', 'shots', 'hits', 'missiles', 'missileHits', 'seconds', 'dodged'] as const) stats[k] = num(st[k], 0);
  for (const k of Object.keys(UNITS) as UnitKind[]) if (bk[k] !== undefined) stats.byKind[k] = num(bk[k], 0);
  return {
    version: SAVE_VERSION, points: Math.round(num(raw.points, 0)), upgrades, drone: oneOf(raw.drone, drones, 'balanced'), difficulty: oneOf(raw.difficulty, ids, 'normal'), missions,
    medals: Array.isArray(raw.medals) ? [...new Set(raw.medals.filter((m): m is string => typeof m === 'string'))] : [], stats, resume: readResume(raw.resume, ids, drones), settings: readSettings(raw.settings, reducedMotion),
  };
}
function readResume(v: unknown, ids: DifficultyId[], drones: DroneId[]): Resume | null {
  const r = obj(v), c = obj(r.checkpoint);
  if (!MISSION_ORDER.includes(r.id as MissionId) || typeof c.stage !== 'number' || !Array.isArray(c.optionalFailed)) return null;
  const flags: Record<string, number> = {};
  for (const [k, n] of Object.entries(obj(c.flags))) if (typeof n === 'number' && Number.isFinite(n)) flags[k] = n;
  return {
    id: r.id as MissionId, seed: num(r.seed, 1), drone: oneOf(r.drone, drones, 'balanced'), difficulty: oneOf(r.difficulty, ids, 'normal'),
    checkpoint: { stage: Math.round(num(c.stage, 0, 0, 20)), dead: [], time: num(c.time, 0), score: num(c.score, 0), kills: num(c.kills, 0), damage: num(c.damage, 0), wave: num(c.wave, 0), optionalFailed: [c.optionalFailed[0] === true, c.optionalFailed[1] === true], flags },
  };
}
function readSettings(v: unknown, reducedMotion: boolean): Settings {
  const r = obj(v), d = defaultSettings(reducedMotion), t = obj(r.touch), k = obj(r.keys);
  const keys = { ...DEFAULT_KEYS };
  for (const a of ACTIONS) if (typeof k[a.id] === 'string' && (k[a.id] as string).length < 24) keys[a.id as Action] = k[a.id] as string;
  const touch = d.touch;
  for (const id of Object.keys(touch) as TouchButton[]) { const b = obj(t[id]), o = touch[id]; touch[id] = { side: b.side === 0 || b.side === 1 ? b.side : o.side, dx: num(b.dx, o.dx, 20, 3000), dy: num(b.dy, o.dy, 20, 3000), size: num(b.size, o.size, TOUCH_SIZE.min, TOUCH_SIZE.max) }; }
  return {
    quality: oneOf(r.quality, ['auto', 'low', 'medium', 'high'] as const, d.quality), sensitivity: num(r.sensitivity, d.sensitivity, 0.2, 3), touchSensitivity: num(r.touchSensitivity, d.touchSensitivity, 0.2, 3), padSensitivity: num(r.padSensitivity, d.padSensitivity, 0.2, 3),
    invertY: bool(r.invertY, d.invertY), assist: num(r.assist, d.assist, 0, 1), sfx: num(r.sfx, d.sfx, 0, 1), music: num(r.music, d.music, 0, 1), vibration: bool(r.vibration, d.vibration),
    textSize: num(r.textSize, d.textSize, 1, 1.3), colorblind: bool(r.colorblind, d.colorblind), reduceFlash: bool(r.reduceFlash, d.reduceFlash), reduceMotion: bool(r.reduceMotion, d.reduceMotion),
    leftHanded: bool(r.leftHanded, d.leftHanded), touchOpacity: num(r.touchOpacity, d.touchOpacity, 0.25, 1), touch, keys, view: oneOf(r.view, ['chase', 'fpv'] as const, d.view),
  };
}

/** Loads, repairs and writes the save. The last good copy is kept so a torn write never loses progress. */
export class SaveStore {
  data: SaveData;
  /** False when the browser refuses to persist anything. */
  persistent = true;
  constructor(private readonly kv: KeyValue, private readonly reducedMotion = false) {
    this.data = this.read(SAVE_KEY) ?? this.read(SAVE_KEY + '.bak') ?? freshSave(reducedMotion);
    this.persistent = this.write();
  }
  private read(key: string): SaveData | null {
    const text = this.kv.get(key);
    if (!text) return null;
    try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null && !Array.isArray(v) ? normalize(v, this.reducedMotion) : null; } catch { return null; }
  }
  write(): boolean {
    const text = JSON.stringify(this.data), old = this.kv.get(SAVE_KEY);
    if (old && old !== text) try { JSON.parse(old); this.kv.set(SAVE_KEY + '.bak', old); } catch { /* keep the older backup */ }
    return this.kv.set(SAVE_KEY, text);
  }
  reset(): void { const keep = this.data.settings; this.data = freshSave(this.reducedMotion); this.data.settings = keep; this.kv.remove(SAVE_KEY + '.bak'); this.write(); this.kv.remove(SAVE_KEY + '.bak'); }
}
