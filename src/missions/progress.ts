import type { SaveData } from '../core/save';
import { MISSION_ORDER } from '../core/save';
import type { Stats } from '../entities/sim';
import type { MissionId, MissionResult } from './types';

export interface Medal { id: string; name: string; desc: string; ok: (c: Context) => boolean }
interface Context { r: MissionResult; s: Stats; save: SaveData; hidden: boolean }
const win = (c: Context): boolean => c.r.won;
export const MEDALS: readonly Medal[] = [
  { id: 'wings', name: 'أجنحة أولى', desc: 'أكمل أي مهمة', ok: win },
  { id: 'untouched', name: 'بلا خدش', desc: 'أكمل مهمة بضرر لا يتجاوز 5', ok: (c) => win(c) && c.r.damage <= 5 },
  { id: 'marksman', name: 'عين الصقر', desc: 'أكمل مهمة بدقة 60% أو أكثر بعد 60 طلقة', ok: (c) => win(c) && c.s.shots >= 60 && c.r.accuracy >= 0.6 },
  { id: 'ghost', name: 'ظل الليل', desc: 'أكمل مهمة الغارة دون أن يكشفك الرادار', ok: (c) => win(c) && c.r.id === 'raid' && c.hidden },
  { id: 'chain', name: 'تفاعل متسلسل', desc: 'دمّر ثلاث آليات بانفجارات متتالية في مهمة واحدة', ok: (c) => c.s.chain >= 3 },
  { id: 'rear', name: 'من الخلف', desc: 'دمّر أربع آليات من الخلف في مهمة واحدة', ok: (c) => c.s.rearKills >= 4 },
  { id: 'cluster', name: 'مطر الحديد', desc: 'أصب أربعة أهداف بقذيفة عنقودية واحدة', ok: (c) => c.s.clusterBest >= 4 },
  { id: 'intercept', name: 'صائد الصواريخ', desc: 'أسقط صاروخين معاديين بالمدفع في مهمة واحدة', ok: (c) => c.s.intercepts >= 2 },
  { id: 'heat', name: 'بصر حراري', desc: 'دمّر ثمانية أهداف بالكاميرا الحرارية في مهمة واحدة', ok: (c) => c.s.thermalKills >= 8 },
  { id: 'iron', name: 'أعصاب فولاذية', desc: 'أكمل مهمة بصعوبة صعب أو واقعي', ok: (c) => win(c) && (c.r.difficulty === 'hard' || c.r.difficulty === 'real') },
  { id: 'wave10', name: 'لا يتراجع', desc: 'ابلغ الموجة العاشرة في الصمود', ok: (c) => c.r.id === 'endless' && c.r.wave >= 10 },
  { id: 'stars', name: 'سيد العاصفة', desc: 'اجمع 20 نجمة', ok: (c) => totalStars(c.save) >= 20 },
];
export const totalStars = (s: SaveData): number => Object.values(s.missions).reduce((a, m) => a + (m?.stars ?? 0), 0);

/** Missions open one after another; the endless mission opens after the third. */
export function isUnlocked(save: SaveData, id: MissionId): boolean {
  const i = MISSION_ORDER.indexOf(id);
  if (i <= 0) return i === 0;
  return save.missions[id === 'endless' ? 'nighthunt' : MISSION_ORDER[i - 1]!]?.won === true;
}
export interface Award { best: boolean; medals: Medal[]; unlocked: MissionId | null }

/** Folds a finished mission into the save. */
export function record(save: SaveData, r: MissionResult, s: Stats, hidden: boolean): Award {
  const before = MISSION_ORDER.filter((id) => isUnlocked(save, id)), old = save.missions[r.id], best = r.score > (old?.score ?? 0);
  save.missions[r.id] = {
    won: r.won || (old?.won ?? false), stars: Math.max(old?.stars ?? 0, r.stars), score: Math.max(old?.score ?? 0, r.score), wave: Math.max(old?.wave ?? 0, r.wave), plays: (old?.plays ?? 0) + 1,
    time: r.won ? Math.min(old?.time || Infinity, r.time) : (old?.time ?? 0), difficulty: best ? (r.difficulty as SaveData['difficulty']) : (old?.difficulty ?? 'normal'),
  };
  save.points += r.points;
  const t = save.stats;
  t.missions++; if (r.won) t.wins++;
  t.kills += s.kills; t.shots += s.shots; t.hits += s.hits; t.missiles += s.missiles; t.missileHits += s.missileHits; t.seconds += r.time; t.dodged += s.dodged;
  for (const [k, n] of Object.entries(s.byKind)) t.byKind[k as keyof typeof t.byKind] = (t.byKind[k as keyof typeof t.byKind] ?? 0) + n;
  const ctx: Context = { r, s, save, hidden }, medals = MEDALS.filter((m) => !save.medals.includes(m.id) && m.ok(ctx));
  save.medals.push(...medals.map((m) => m.id));
  save.resume = null;
  return { best, medals, unlocked: MISSION_ORDER.find((id) => !before.includes(id) && isUnlocked(save, id)) ?? null };
}
