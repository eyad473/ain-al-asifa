import { spawnBoss, bossPhase } from '../ai/boss';
import { alertAll } from '../ai/commander';
import { BASE, SITES } from '../config/worldmap';
import type { UnitKind } from '../config/units';
import { RADAR_POS } from '../world/layout';
import { alertAir } from './early';
import type { MissionRunner, SpawnRow } from './runner';
import type { MissionDef } from './types';

const S = SITES, B = BASE;
type Gate = readonly [number, number];
const relayWave = (gate: Gate, kinds: readonly UnitKind[]): SpawnRow[] =>
  kinds.map((k, i) => [k, gate[0] + (i % 3) * 9 - 9, gate[1] + Math.floor(i / 3) * 11 - 6, Math.atan2(gate[0] - S.relay.x, gate[1] - S.relay.z)] as const);
const NORTH: Gate = [-330, -90], EAST: Gate = [-70, 215], SOUTH: Gate = [-395, 520];
const STORM_WAVES: readonly { gate: Gate; kinds: readonly UnitKind[]; at: number }[] = [
  { at: 4, gate: NORTH, kinds: ['apc', 'rifle', 'rifle', 'rifle'] },
  { at: 48, gate: EAST, kinds: ['apc', 'apc', 'rifle', 'rocket'] },
  { at: 95, gate: SOUTH, kinds: ['tank', 'rifle', 'rifle', 'rocket', 'rocket'] },
  { at: 142, gate: NORTH, kinds: ['tank', 'apc', 'truck', 'rifle', 'rifle'] },
  { at: 192, gate: EAST, kinds: ['tank', 'tank', 'apc', 'rocket', 'rocket'] },
];
const HALF = 2;
function relayTick(first: number, last: number) {
  return (m: MissionRunner): void => {
    const base = STORM_WAVES[first]!.at - 4;
    for (let i = first; i <= last; i++) {
      const w = STORM_WAVES[i]!;
      if (m.flags[`w${i}`] || m.stageTime < w.at - base) continue;
      m.flags[`w${i}`] = 1; m.wave = i + 1;
      m.group(10 + i, 'wave', relayWave(w.gate, w.kinds), { siege: true });
      m.sim.events.emit('wave', w.gate[0], 0, w.gate[1], i + 1);
      m.say(`القيادة: موجة من ${w.gate === NORTH ? 'الشمال' : w.gate === EAST ? 'الشرق' : 'الجنوب'}.`);
    }
  };
}
const wavesDone = (last: number) => (m: MissionRunner): boolean => m.flags[`w${last}`] === 1 && m.alive('wave') === 0;
const relayFrac = (m: MissionRunner): number => { const r = m.sim.units[m.sim.defendId]; return r && r.alive ? r.hp / r.maxHp : 0; };

export const STORMEYE: MissionDef = {
  id: 'stormeye', index: 5, name: 'عين الإعصار', tod: 'storm', par: 330,
  brief: 'عاصفة رملية تعزل محطة الترحيل. أبقها تعمل حتى تنكسر الموجات الخمس.',
  tip: 'الكاميرا الحرارية ترى عبر الغبار. ابدأ بالدبابات لأنها أخطر على المحطة.',
  start: [S.relay.x + 6, 22, S.relay.z + 32, 0],
  setup: (m) => {
    const r = m.sim.spawn('relay', S.relay.x, S.relay.z, 0, 'friend', 'relay');
    m.sim.defendId = r.id;
    if (m.flags.relayHp) r.hp = Math.max(r.maxHp * 0.5, m.flags.relayHp);
  },
  stages: [
    { text: 'احمِ محطة الترحيل', say: 'القيادة: الرؤية شبه معدومة. اعتمد على الحرارة والرادار.', tick: relayTick(0, HALF), goal: { type: 'custom', done: wavesDone(HALF), progress: (m) => `المحطة ${Math.round(relayFrac(m) * 100)}%` } },
    {
      text: 'اصمد حتى آخر موجة', checkpoint: true, resume: [S.relay.x + 6, 22, S.relay.z + 32], say: 'القيادة: نصف الطريق. القادم أثقل.',
      enter: (m) => { for (const k of ['w3', 'w4']) delete m.flags[k]; if (m.checkpoint) m.checkpoint.flags.relayHp = m.sim.units[m.sim.defendId]!.hp; },
      tick: relayTick(HALF + 1, 4), goal: { type: 'custom', done: wavesDone(4), progress: (m) => `المحطة ${Math.round(relayFrac(m) * 100)}%` },
    },
  ],
  event: {
    when: (m) => m.stageIdx === 1 && m.stageTime > 24,
    run: (m) => {
      m.say('القيادة: جدار الغبار يضربنا الآن، ومعه درونات معادية!');
      m.sim.cond.sight = 0.27; m.sim.cond.windX *= 1.4; m.sim.cond.gust = 1.5;
      m.group(20, 'air', [['drone', S.relay.x + 130, S.relay.z - 90], ['drone', S.relay.x + 140, S.relay.z - 70]]); alertAir(m);
    },
  },
  fail: (m) => (relayFrac(m) <= 0 ? 'دُمّرت محطة الترحيل' : null),
  optional: [{ text: 'أبقِ المحطة فوق 60%', ok: (m) => relayFrac(m) >= 0.6 }, { text: 'أسقط الدرونين المعاديين', ok: (m) => m.killed('air') >= 2 }],
};

const STEALTH_ALT = 20;
function radarSweep(m: MissionRunner, dt: number): void {
  const p = m.sim.player;
  if (m.detect < 0) m.detect = 0;
  const d = Math.hypot(p.x - RADAR_POS[0], p.z - RADAR_POS[1]);
  const seen = p.agl > STEALTH_ALT && d < 1000 && !m.detectedOnce;
  m.detect = Math.max(0, Math.min(1, m.detect + (seen ? dt * 0.32 * Math.min(1.6, p.agl / 30) : -dt * 0.22)));
  if (m.detect >= 1 && !m.detectedOnce) alarm(m, 'القيادة: كشفك الرادار! القاعدة في حالة تأهب.');
}
function alarm(m: MissionRunner, text: string): void {
  m.detectedOnce = true;
  if (text) m.say(text);
  alertAll(m.sim, 700, B.x, B.z);
  m.group(30, 'air', [['drone', B.x - 40, B.z + 20], ['drone', B.x - 20, B.z + 40]]);
  alertAir(m);
}
export const RAID: MissionDef = {
  id: 'raid', index: 6, name: 'الغارة', tod: 'dawn', par: 260,
  brief: `ادخل عبر الوادي الجاف وابقَ تحت ${STEALTH_ALT} مترًا. دمّر رادار القيادة ثم اخرج جنوبًا.`,
  tip: 'مؤشر الكشف يرتفع كلما علوت. التلال والوادي يحجبانك.',
  start: [-600, 9, -22, -Math.PI / 2],
  setup: (m) => {
    m.sim.spawn('radar', RADAR_POS[0], RADAR_POS[1], 0, 'enemy', 'radar');
    m.group(1, 'guard', [['aa', B.x + 20, B.z - 20, 1.57], ['tank', B.x + 40, B.z - 60, 0]]);
    m.group(1, 'guard', [['rifle', B.x + 66, B.z - 60], ['rifle', B.x + 96, B.z - 58, 2], ['rocket', B.x + 76, B.z - 52, 3], ['rifle', B.x - 20, B.z + 30, 1]]);
    m.group(2, 'guard', [['apc', B.x - 160, B.z, 1.57]], { route: [[B.x - 170, B.z + 10], [B.x - 230, B.z + 40], [20, -245]] });
    m.group(3, 'wadi', [['apc', -200, 20, 1.57], ['rifle', -206, 26, 1.57], ['rifle', -194, 24, 1.57]], { route: [[-190, 20], [-290, 15], [-110, 130]] });
  },
  stages: [
    { text: 'تسلل عبر الوادي إلى جوار القاعدة', goal: { type: 'reach', x: 60, z: -20, r: 60 }, tick: radarSweep, zones: [[60, -20, 60]], say: 'القيادة: ابقَ منخفضًا. دورية واحدة في الوادي، تجنبها أو أسكتها سريعًا.' },
    { text: 'دمّر رادار القيادة', goal: { type: 'kill', tag: 'radar' }, tick: radarSweep, checkpoint: true, resume: [60, 9, -20], say: 'القيادة: الرادار في الركن الشمالي الشرقي. درعه سميك، استخدم الصواريخ.' },
    { text: 'اخرج نحو نقطة الالتقاط جنوبًا', goal: { type: 'reach', x: 330, z: 420, r: 45 }, say: 'القيادة: الرادار سقط! نقطة الالتقاط في المعسكر الجنوبي.' },
  ],
  event: {
    when: (m) => m.stageIdx === 2,
    run: (m) => {
      if (!m.detectedOnce) { const keep = m.detectedOnce; alarm(m, ''); m.detectedOnce = keep; }
      m.say('القيادة: يغلقون طريق الخروج! مضاد جوي ومدرعة عند الموقع الشرقي.');
      m.group(31, 'block', [['aa', S.samC.x - 60, S.samC.z + 60, 0], ['apc', S.samC.x - 90, S.samC.z + 90, 0], ['rocket', S.samC.x - 70, S.samC.z + 80, 0]]);
      alertAll(m.sim, 1500, B.x, B.z);
    },
  },
  optional: [{ text: 'لا يكشفك الرادار قبل تدميره', ok: (m) => !m.detectedOnce, live: true }, { text: 'اخرج خلال 75 ثانية من التدمير', ok: (m) => m.stageIdx < 2 || m.stageTime <= 75 }],
};

export const CITADEL: MissionDef = {
  id: 'citadel', index: 7, name: 'مقر القيادة', tod: 'sunset', par: 400,
  brief: 'كل ما بقي من الجيش داخل هذه الأسوار. اقتحم القاعدة، واستعد لما يخرج من ساحتها.',
  tip: 'للمنصة أربع نقاط ضعف. المبادلات الخلفية تنفتح لثوانٍ فقط.',
  start: [240, 40, 60, 0],
  stages: [
    {
      text: 'اكسر دفاعات البوابة الجنوبية', goal: { type: 'kill', tag: 'gate' }, say: 'القيادة: هذه هي. افتح البوابة.',
      enter: (m) => {
        m.group(1, 'gate', [['tank', B.x - 16, B.z + 140, Math.PI], ['apc', B.x + 26, B.z + 146, Math.PI]]);
        m.group(1, 'gateinf', [['rifle', B.x - 14, B.z + 132, Math.PI], ['rifle', B.x + 14, B.z + 132, Math.PI], ['rocket', B.x + 4, B.z + 126, Math.PI], ['rifle', B.x - 20, B.z + 128, Math.PI]]);
      },
    },
    {
      text: 'دمّر المضادات داخل القاعدة', goal: { type: 'kill', tag: 'aa' }, say: 'القيادة: مضادان في الداخل. خزانات الوقود في الركن الجنوبي الشرقي قد تساعدك.',
      enter: (m) => {
        m.group(2, 'aa', [['aa', B.x + 92, B.z + 48, Math.PI], ['aa', B.x - 60, B.z + 30, Math.PI]]);
        m.group(2, 'inner', [['tank', B.x + 30, B.z + 10, Math.PI], ['rifle', B.x + 30, B.z - 24, Math.PI], ['rifle', B.x - 26, B.z - 26, Math.PI], ['rocket', B.x - 34, B.z + 30, Math.PI], ['rocket', B.x + 60, B.z, Math.PI]]);
      },
    },
    {
      text: 'دمّر المنصة «ليفياثان»', goal: { type: 'kill', tag: 'boss' }, checkpoint: true, resume: [B.x, 45, B.z + 170], say: 'القيادة: الأرض تهتز... شيء ضخم يخرج من الحظائر!',
      enter: (m) => {
        const b = spawnBoss(m.sim, B.x + 10, B.z - 40, Math.PI);
        b.route = [[B.x + 10, B.z + 40], [B.x - 50, B.z + 10], [B.x - 40, B.z - 35], [B.x + 40, B.z - 35], [B.x + 45, B.z + 30]];
        b.aware = 1.1; b.squad = 3;
        if (!m.first('boss')) return;
        m.group(3, 'bossguard', [['rifle', B.x - 26, B.z - 26, Math.PI], ['rocket', B.x + 32, B.z - 24, Math.PI]]);
      },
      tick: (m) => {
        const b = m.first('boss');
        if (!b) return;
        const ph = bossPhase(m.sim, b);
        if (ph === (m.flags.bp ?? 1)) return;
        m.flags.bp = ph;
        // A field patch between phases keeps a long fight about skill, not attrition.
        const p = m.sim.player;
        p.hp = Math.min(p.spec.hp, p.hp + p.spec.hp * 0.4);
        if (ph === 2) { m.say('القيادة: المدافع سقطت! المبادلات الحرارية في الخلف تنفتح لثوانٍ. اضربها.'); m.group(4, 'support', [['drone', B.x - 60, B.z - 80], ['drone', B.x + 60, B.z - 80]]); alertAir(m); }
        else { m.say('القيادة: النواة مكشوفة! أفرغ كل ما لديك.'); m.group(5, 'support', [['apc', B.x - 120, B.z, -1.57], ['truck', B.x - 130, B.z + 6, -1.57]]); }
      },
    },
  ],
  event: {
    when: (m) => m.killed('aa') >= 1,
    run: (m) => { m.say('القيادة: تعزيزات من البوابة الغربية!'); m.group(6, 'reinforce', [['apc', B.x - 170, B.z, -1.57], ['apc', B.x - 184, B.z + 4, -1.57], ['truck', B.x - 198, B.z, -1.57]], { route: [[B.x - 60, B.z], [B.x + 10, B.z + 20], [B.x - 120, B.z]] }); },
  },
  optional: [{ text: 'فجّر أربعة خزانات وقود', ok: (m) => (m.sim.stats.byKind.fuel ?? 0) >= 4 }, { text: 'أنهِ المهمة خلال 8 دقائق', ok: (m) => m.time <= 480 }],
};
