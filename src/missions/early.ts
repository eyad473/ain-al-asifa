import { SITES } from '../config/worldmap';
import type { MissionRunner } from './runner';
import type { MissionDef } from './types';

const hpAbove = (f: number) => (m: MissionRunner): boolean => m.sim.player.hp >= m.sim.player.spec.hp * f;
const S = SITES;

export const TAKEOFF: MissionDef = {
  id: 'takeoff', index: 1, name: 'أول إقلاع', tod: 'dawn', par: 300,
  brief: 'ميدان التدريب هادئ هذا الفجر. اختبر الدرون، ثم أوقف دورية مدرعات تقترب من الشمال.',
  tip: 'المدرعات ضعيفة من الخلف. دُر حولها بدل مواجهتها.',
  start: [-400, 4, 500, 0],
  setup: (m) => {
    for (const [x, z] of [[-418, 404], [-400, 398], [-382, 404]] as const) m.sim.spawn('target', x, z, 0, 'enemy', 'plate');
  },
  stages: [
    { text: 'حرّك الدرون إلى الأمام نحو ساحة الأهداف', goal: { type: 'learn', lesson: 'move' }, say: 'القيادة: الأنظمة تعمل. تقدّم بهدوء.' },
    { text: 'ارتفع فوق 24 مترًا', goal: { type: 'learn', lesson: 'climb' }, say: 'القيادة: الارتفاع يكشف لك الساحة، ويكشفك أيضًا.' },
    { text: 'دمّر الألواح الثلاثة بالمدفع', goal: { type: 'kill', tag: 'plate' }, say: 'القيادة: أطلق رشقات قصيرة حتى لا يسخن المدفع.' },
    {
      text: 'أبقِ الهدف في المنتصف حتى يكتمل القفل، ثم أطلق صاروخًا', goal: { type: 'learn', lesson: 'missile' },
      enter: (m) => { m.sim.spawn('target', -400, 330, 0, 'enemy', 'dummy').hp = 150; },
      // Shooting the dummy with the cannon must not make the lesson impossible.
      tick: (m) => { if (m.alive('dummy') === 0 && m.sim.stats.missileHits === 0) m.sim.spawn('target', -400, 330, 0, 'enemy', 'dummy').hp = 150; },
      say: 'القيادة: هدف مدرّع في الشمال. القفل يحتاج ثانية واحدة.',
    },
    { text: 'استخدم الدفعة السريعة', goal: { type: 'learn', lesson: 'boost' }, say: 'القيادة: الدفعة تخرجك من مسار القذائف.' },
    { text: 'أطلق الشعلات', goal: { type: 'learn', lesson: 'flares' }, say: 'القيادة: عند إنذار الصاروخ، الشعلات أولًا ثم المناورة.' },
    {
      text: 'دمّر المدرعات الثلاث', goal: { type: 'kill', tag: 'apc' }, checkpoint: true, resume: [-400, 30, 440],
      say: 'القيادة: انتهى التدريب. ثلاث مدرعات على الطريق الشمالي.',
      enter: (m) => {
        m.group(1, 'apc', [['apc', -318, 170, Math.PI], ['apc', -330, 110, Math.PI]], { route: [[-335, 260], [-390, 400], [-330, 130]] });
        m.group(1, 'apc', [['apc', -345, 30, Math.PI]], { route: [[-335, 240], [-400, 420], [-330, 130]] });
        m.group(2, 'inf', [['rifle', -300, 250, Math.PI], ['rifle', -292, 256, Math.PI], ['rifle', -306, 244, Math.PI]]);
      },
    },
    {
      text: 'صُدّ الدبابة وحراستها', goal: { type: 'kill', tag: 'armor' }, say: 'القيادة: دبابة على الطريق. درعها الأمامي لا يُخترق بالمدفع، فاضربها بالصواريخ أو من الخلف.',
      enter: (m) => { m.group(3, 'armor', [['tank', -330, 60, Math.PI], ['apc', -338, 30, Math.PI]], { route: [[-320, 200], [-400, 410], [-330, 100]] }); m.group(3, 'inf', [['rifle', -326, 72, Math.PI], ['rifle', -334, 74, Math.PI]], { route: [[-320, 200], [-400, 410]] }); },
    },
  ],
  event: {
    when: (m) => m.killed('apc') >= 1,
    run: (m) => {
      m.say('القيادة: حركة في الشرق! شاحنة إصلاح مع حراسة. أوقفها قبل أن ترمّمهم.');
      const units = m.group(1, 'truck', [['truck', -230, 180, 1.2], ['rocket', -236, 186, 1.2], ['rifle', -226, 188, 1.2]]);
      units[0]!.route = [[-310, 220], [-340, 300]]; units[0]!.loopRoute = false;
    },
  },
  optional: [{ text: 'أنهِ المهمة والهيكل فوق 60%', ok: hpAbove(0.6) }, { text: 'دمّر شاحنة الإصلاح', ok: (m) => m.killed('truck') >= 1 }],
};

const escaped = (m: MissionRunner): number => m.flags.escaped ?? 0;
/** Convoy vehicles leave the map at the end of the road. */
function convoyTick(ex: number, ez: number) {
  return (m: MissionRunner): void => {
    for (const u of m.sim.units) {
      if (!u.active || !u.alive || !u.keepRoute || Math.hypot(u.x - ex, u.z - ez) > 26) continue;
      u.active = false; u.alive = false; u.escaped = true;
      m.flags.escaped = escaped(m) + 1;
      m.say('القيادة: آلية خرجت من المنطقة!');
    }
  };
}
export const CONVOY: MissionDef = {
  id: 'convoy', index: 2, name: 'رتل الظهيرة', tod: 'noon', par: 270,
  brief: 'رتلان يغادران القاعدة: الأول جنوبًا والثاني غربًا. لا تسمح بخروج أكثر من آليتين من المنطقة.',
  tip: 'دمّر المقدمة أولًا فيتكدس الباقي، ثم أسقط القذائف العنقودية.',
  start: [60, 40, 260, -0.6],
  stages: [
    {
      text: 'أوقف الرتل الجنوبي', goal: { type: 'kill', tag: 'convoy' }, say: 'القيادة: الرتل يعبر البوابة الجنوبية الآن.',
      tick: convoyTick(-20, 690),
      enter: (m) => {
        const route: [number, number][] = [[258, -60], [185, 120], [120, 330], [10, 560], [-20, 690]];
        m.group(1, 'convoy', [['apc', 256, 0, Math.PI], ['tank', 258, -24, Math.PI], ['truck', 258, -48, Math.PI], ['truck', 259, -70, Math.PI], ['truck', 260, -92, Math.PI], ['tank', 260, -116, Math.PI], ['apc', 260, -138, Math.PI]], { keepRoute: true, loopRoute: false, route: route.slice(1) });
      },
    },
    {
      text: 'أوقف الرتل الغربي قبل خروجه', goal: { type: 'kill', tag: 'convoy2' }, checkpoint: true, resume: [40, 45, -120],
      say: 'القيادة: الرتل الثاني على الطريق الغربي، ومعه مضاد جوي.',
      tick: convoyTick(-690, -306),
      enter: (m) => {
        const route: [number, number][] = [[-120, -230], [-260, -260], [-430, -290], [-690, -306]];
        m.group(4, 'rear', [['apc', -230, -200, 0], ['rocket', -238, -196, 0], ['rocket', -222, -196, 0]], { route: [[-150, -215], [-260, -240]] });
        m.group(2, 'convoy2', [['apc', -10, -238, Math.PI / 2], ['aa', 14, -243, Math.PI / 2], ['truck', 38, -249, Math.PI / 2], ['truck', 60, -253, Math.PI / 2], ['truck', 82, -257, Math.PI / 2], ['tank', 106, -259, Math.PI / 2], ['apc', 130, -260, Math.PI / 2]], { keepRoute: true, loopRoute: false, route });
      },
    },
  ],
  event: {
    when: (m) => m.killed('convoy') >= 3,
    run: (m) => {
      m.say('القيادة: كمين! فريق صواريخ يتحرك من المستودع نحوك.');
      m.group(3, 'ambush', [['apc', 10, 90, -1.2], ['rocket', 2, 82, -1.2], ['rocket', -6, 88, -1.2], ['rifle', 4, 98, -1.2], ['rifle', -2, 102, -1.2]], { route: [[120, 200], [160, 300]] });
    },
  },
  fail: (m) => (escaped(m) > 2 ? 'خرج الرتل من المنطقة' : null),
  optional: [{ text: 'لا تخرج أي آلية', ok: (m) => escaped(m) === 0, live: true }, { text: 'دمّر آليتين من الخلف', ok: (m) => m.sim.stats.rearKills >= 2 }],
};

export const NIGHTHUNT: MissionDef = {
  id: 'nighthunt', index: 3, name: 'صيد ليلي', tod: 'night', par: 300,
  brief: 'ست آليات تختبئ تحت شباك التمويه. لن تراها بالكاميرا العادية. ابحث عن حرارتها.',
  tip: 'الكاميرا الحرارية تكشف المحركات من بعيد. والطيران البطيء أهدأ.',
  start: [120, 45, 470, -0.9],
  stages: [
    {
      text: 'اعثر على الآليات المموهة ودمّرها بالكاميرا الحرارية', goal: { type: 'kill', tag: 'hidden' },
      zones: [[S.camp.x, S.camp.z, 70], [S.depot.x, S.depot.z, 75], [130, 210, 60]],
      say: 'القيادة: ثلاث مناطق محتملة على خريطتك. شغّل الكاميرا الحرارية.',
      enter: (m) => {
        m.group(1, 'hidden', [['tank', S.camp.x - 12, S.camp.z + 2, 1], ['truck', S.camp.x + 14, S.camp.z - 9, 2.4]], { camo: true });
        m.group(2, 'hidden', [['aa', S.depot.x + 6, S.depot.z + 4, 0.4], ['tank', S.depot.x + 20, S.depot.z - 8, 0]], { camo: true });
        m.group(3, 'hidden', [['apc', 128, 214, 1.4], ['apc', 142, 222, 1.6]], { camo: true });
        m.group(1, 'guard', [['rifle', S.camp.x + 8, S.camp.z + 12], ['rifle', S.camp.x - 20, S.camp.z - 8, 1], ['rocket', S.camp.x + 22, S.camp.z - 2, 2]], { route: [[S.camp.x + 24, S.camp.z + 16], [S.camp.x - 24, S.camp.z + 12], [S.camp.x, S.camp.z - 24]] });
        m.group(2, 'guard', [['rifle', S.depot.x - 12, S.depot.z + 16], ['rifle', S.depot.x + 28, S.depot.z + 4], ['rocket', S.depot.x - 26, S.depot.z]], { route: [[S.depot.x + 26, S.depot.z + 22], [S.depot.x - 26, S.depot.z + 20], [S.depot.x, S.depot.z - 24]] });
      },
    },
    {
      text: 'دمّر مركبة القيادة قبل وصولها إلى القاعدة', goal: { type: 'kill', tag: 'command' }, checkpoint: true, resume: [40, 45, 260],
      say: 'القيادة: مركبة القيادة تهرب شمالًا نحو البوابة الجنوبية. أسرع!',
      enter: (m) => {
        const route: [number, number][] = [[185, 120], [215, 30], [258, -60], [260, -150]];
        m.group(4, 'command', [['truck', 60, 440, 0]], { keepRoute: true, loopRoute: false, route: [[170, 220], ...route] });
        m.group(4, 'escort', [['apc', 80, 412, 0], ['apc', 40, 480, 0], ['tank', 48, 462, 0]], { keepRoute: true, loopRoute: false, route: [[170, 220], ...route] });
      },
    },
  ],
  event: {
    when: (m) => m.killed('hidden') >= 3,
    run: (m) => {
      m.say('القيادة: أطلقوا دورية تبحث عنك. ابقَ في الظلام.');
      m.group(5, 'patrol', [['apc', 180, 60, Math.PI], ['apc', 190, 40, Math.PI], ['rocket', 184, 70, Math.PI]], { route: [[150, 230], [60, 330], [-20, 100], [180, 100]] });
    },
  },
  fail: (m) => {
    const c = m.first('command');
    return c && Math.hypot(c.x - 260, c.z + 150) < 24 ? 'وصلت مركبة القيادة إلى القاعدة' : null;
  },
  optional: [{ text: 'دمّر أربعة أهداف والكاميرا الحرارية تعمل', ok: (m) => m.sim.stats.thermalKills >= 4 }, { text: 'أنهِ المهمة والهيكل فوق 50%', ok: hpAbove(0.5) }],
};

const SAMS = ['samA', 'samB', 'samC', 'samD'] as const;
const NAMES = { samA: 'الشمال', samB: 'الغرب', samC: 'الشرق', samD: 'الجنوب' };
export const UMBRELLA: MissionDef = {
  id: 'umbrella', index: 4, name: 'مظلة النار', tod: 'sunset', par: 330,
  brief: 'أربعة مواقع دفاع جوي تتشارك بيانات الرادار. اختر ترتيبك: كل موقع يسقط يُضعف دقة البقية.',
  tip: 'اقترب خلف التلال وعلى ارتفاع منخفض، واضرب أثناء توقف الرشقة.',
  start: [-110, 30, 120, 0],
  setup: (m) => {
    SAMS.forEach((id, i) => {
      if (m.flags[id]) return;
      const s = S[id];
      m.group(i + 1, id, [['aa', s.x, s.z, Math.PI]]);
      m.group(i + 1, 'crew', [['rifle', s.x + 8, s.z + 6], ['rifle', s.x - 7, s.z + 8, 2], ['rocket', s.x + 20, s.z + 11, 1]]);
      if (i % 2 === 0) m.group(i + 1, 'crew', [['apc', s.x + 30, s.z + 24, 1.5]], { route: [[s.x + 34, s.z + 26], [s.x - 30, s.z + 26]] });
    });
  },
  stages: [
    {
      text: 'أسكت موقعين من مواقع الدفاع الجوي', say: 'القيادة: أربعة مواقع مترابطة. ابدأ بمن تشاء.',
      zones: SAMS.map((id) => [S[id].x, S[id].z, 40] as const),
      goal: { type: 'custom', done: (m) => sites(m) >= 2, progress: (m) => `${Math.min(2, sites(m))}/2` }, tick: samTick,
    },
    {
      text: 'أسكت بقية الشبكة', checkpoint: true, resume: [-110, 30, 120], say: 'القيادة: نصف الشبكة سقط، ودقتهم تتراجع.',
      zones: SAMS.map((id) => [S[id].x, S[id].z, 40] as const),
      goal: { type: 'custom', done: (m) => sites(m) >= 4, progress: (m) => `${sites(m)}/4` }, tick: samTick,
    },
  ],
  event: {
    when: (m) => sites(m) >= 2 && m.stageTime > 4,
    run: (m) => { m.say('القيادة: درونات معادية في الجو! تخلّص منها أو اختبئ في الوادي.'); m.group(9, 'air', [['drone', -20, -180], ['drone', 10, -170], ['drone', 30, -200]]); alertAir(m); },
  },
  optional: [{ text: 'أسقط الدرونات المعادية الثلاثة', ok: (m) => m.killed('air') >= 3 }, { text: 'ضلّل ثلاثة صواريخ', ok: (m) => m.sim.stats.dodged + m.sim.stats.intercepts >= 3 }],
};
function sites(m: MissionRunner): number { return SAMS.reduce((n, id) => n + (m.flags[id] ? 1 : 0), 0); }
function samTick(m: MissionRunner): void {
  for (const id of SAMS) {
    if (m.flags[id] || m.killed(id) === 0) continue;
    m.flags[id] = 1;
    m.sim.enemyAim = 1 - sites(m) * 0.15;
    m.say(`القيادة: موقع ${NAMES[id]} خارج الخدمة. الشبكة تفقد دقتها.`);
  }
}
export function alertAir(m: MissionRunner): void {
  const p = m.sim.player;
  for (const u of m.sim.units) if (u.alive && u.kind === 'drone') { u.aware = 1.1; u.knownX = p.x; u.knownY = p.y; u.knownZ = p.z; u.knownAge = 0; }
}
