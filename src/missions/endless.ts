import { SITES } from '../config/worldmap';
import type { UnitKind } from '../config/units';
import { alertAll } from '../ai/commander';
import type { MissionRunner, SpawnRow } from './runner';
import type { MissionDef } from './types';

const HOME = SITES.depot;
const GATES: readonly (readonly [number, number])[] = [[-230, 30], [130, 210], [170, -10], [-120, -90], [60, 260]];
export interface Modifier { id: string; name: string; apply: (m: MissionRunner) => void; extra?: readonly UnitKind[] }
export const MODIFIERS: readonly Modifier[] = [
  { id: 'dust', name: 'غبار كثيف: الرؤية أضعف للجميع', apply: (m) => { m.sim.cond.sight = 0.45; } },
  { id: 'marksmen', name: 'رماة مهرة: دقة الأعداء أعلى', apply: (m) => { m.sim.enemyAim = 1.35; } },
  { id: 'swarm', name: 'سرب: درونات معادية إضافية', apply: () => undefined, extra: ['drone', 'drone', 'drone'] },
  { id: 'armor', name: 'طابور مدرع: دبابة إضافية', apply: () => undefined, extra: ['tank'] },
  { id: 'supply', name: 'إمداد: امتلأت ذخيرتك', apply: (m) => { const p = m.sim.player; p.missiles = p.spec.missiles; p.clusters = p.spec.clusters; p.flares = p.spec.flares; } },
  { id: 'gale', name: 'رياح عاتية: الدرون ينجرف', apply: (m) => { m.sim.cond.windX = 14; m.sim.cond.gust = 1.4; } },
  { id: 'recruits', name: 'مجندون جدد: دقة الأعداء أقل', apply: (m) => { m.sim.enemyAim = 0.65; }, extra: ['rifle', 'rifle', 'rifle'] },
];

/** Composition grows by a budget, so late waves mix kinds instead of only adding numbers. */
export function composeWave(n: number, roll: () => number): UnitKind[] {
  const cost: Partial<Record<UnitKind, number>> = { rifle: 1, rocket: 2, apc: 4, truck: 3, drone: 3, tank: 7, aa: 8 };
  const pool: UnitKind[] = ['rifle', 'rifle', 'apc'];
  if (n >= 2) pool.push('rocket', 'rocket'); if (n >= 3) pool.push('drone', 'tank'); if (n >= 4) pool.push('truck'); if (n >= 5) pool.push('aa');
  let budget = 6 + n * 3.2;
  const out: UnitKind[] = [], limit: Partial<Record<UnitKind, number>> = { aa: 1 + Math.floor(n / 6), truck: 1, tank: 1 + Math.floor(n / 3), drone: 1 + Math.floor(n / 2) };
  for (let guard = 0; guard < 80 && budget >= 1 && out.length < 24; guard++) {
    const k = pool[Math.floor(roll() * pool.length)]!, c = cost[k]!;
    if (c > budget || (limit[k] !== undefined && out.filter((o) => o === k).length >= limit[k])) continue;
    out.push(k); budget -= c;
  }
  return out;
}

function nextWave(m: MissionRunner): void {
  const sim = m.sim, n = ++m.wave, rng = sim.rng;
  sim.cond.sight = 0.95; sim.enemyAim = 1; sim.cond.windX = 2.5; sim.cond.gust = 0.4; m.modifier = '';
  const kinds = composeWave(n, () => rng.next());
  if (n > 1) {
    const mod = rng.pick(MODIFIERS);
    m.modifier = mod.name; mod.apply(m);
    if (mod.extra) kinds.push(...mod.extra);
  }
  const a = rng.int(0, GATES.length - 1), b = (a + rng.int(1, GATES.length - 1)) % GATES.length;
  const rows: SpawnRow[] = kinds.map((k, i) => {
    const g = GATES[i % 2 ? a : b]!;
    return [k, g[0] + rng.spread(20), g[1] + rng.spread(20), Math.atan2(g[0] - HOME.x, g[1] - HOME.z)] as const;
  });
  m.group(n % 20, 'wave', rows, { route: [[HOME.x + 10, HOME.z + 34], [HOME.x - 34, HOME.z], [HOME.x + 34, HOME.z - 20]] });
  if (n > 2) alertAll(sim, 600, HOME.x, HOME.z);
  sim.events.emit('wave', HOME.x, 0, HOME.z, n, m.modifier);
  m.say(n === 1 ? 'القيادة: لا نهاية لهم. اصمد قدر ما تستطيع.' : `القيادة: الموجة ${n}. ${m.modifier}`);
  if (n === 6 && !(m.checkpoint && m.checkpoint.wave === 5)) { m.wave = 5; m.saveCheckpoint(0); m.wave = 6; sim.events.emit('checkpoint', sim.player.x, sim.player.y, sim.player.z); }
}

export const ENDLESS: MissionDef = {
  id: 'endless', index: 8, name: 'الصمود', tod: 'noon', par: 0,
  brief: 'موجات بلا نهاية حول المستودع، وكل موجة تحمل ظرفًا جديدًا. تجاوز الموجة الخامسة لتُحسب لك المهمة.',
  tip: 'بين الموجات ثوانٍ قليلة: استعد ذخيرتك وغيّر موقعك.',
  start: [HOME.x, 35, HOME.z + 40, 0],
  stages: [{
    text: 'اصمد أمام الموجات', resume: [HOME.x, 35, HOME.z + 40],
    goal: { type: 'custom', done: () => false, progress: (m) => (m.wave ? `الموجة ${m.wave} · المتبقي ${m.alive('wave')}` : 'استعد') },
    enter: (m) => { m.flags.next = m.time + 4; },
    tick: (m) => {
      if (m.flags.next && m.time >= m.flags.next) { m.flags.next = 0; nextWave(m); }
      else if (!m.flags.next && m.alive('wave') === 0) {
        m.flags.next = m.time + 7;
        const p = m.sim.player;
        p.hp = Math.min(p.spec.hp, p.hp + p.spec.hp * 0.18); m.sim.stats.score += 100 * m.wave;
        m.say(`القيادة: انتهت الموجة ${m.wave}. لديك ثوانٍ.`);
      }
    },
  }],
  event: { when: (m) => m.wave === 4, run: (m) => { m.say('القيادة: انتبه، مضاد جوي انضم إلى الموجة!'); m.group(4, 'wave', [['aa', GATES[0]![0], GATES[0]![1], -1.5]], { route: [[HOME.x - 60, HOME.z]] }); } },
  optional: [{ text: 'تجاوز الموجة 8', ok: (m) => m.wave > 8 }, { text: 'تجاوز الموجة 12', ok: (m) => m.wave > 12 }],
};
