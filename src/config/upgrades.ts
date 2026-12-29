export type UpgradeId =
  | 'pierce' | 'dual' | 'killcool' | 'seeker' | 'split'
  | 'evade' | 'plate' | 'repair' | 'blind' | 'laststand'
  | 'scan' | 'sticky' | 'quiet' | 'focus' | 'wingman';
export type Branch = 'attack' | 'survive' | 'systems';
export interface Upgrade { id: UpgradeId; branch: Branch; tier: number; cost: number; name: string; desc: string }

const COST = [300, 600, 1000, 1500, 2200];
const make = (branch: Branch, list: [UpgradeId, string, string][]): Upgrade[] =>
  list.map(([id, name, desc], i) => ({ id, branch, tier: i + 1, cost: COST[i]!, name, desc }));

export const BRANCHES: Record<Branch, string> = { attack: 'الهجوم', survive: 'البقاء', systems: 'الأنظمة' };
export const UPGRADES: readonly Upgrade[] = [
  ...make('attack', [
    ['pierce', 'طلقات خارقة', 'تخترق طلقات المدفع الجنود، وتؤذي الدروع الجانبية بضعف القوة.'],
    ['dual', 'قفل مزدوج', 'يُقفل على هدفين معًا، ويُطلق صاروخين بضغطة واحدة.'],
    ['killcool', 'إيقاع القتل', 'كل تدمير يبرّد المدفع ويُنهي توقفه فورًا.'],
    ['seeker', 'قنابل ملاحِقة', 'تنحرف القنابل العنقودية نحو الآليات القريبة من سقوطها.'],
    ['split', 'رأس انشطاري', 'عند التدمير بصاروخ تنطلق ثلاثة صواريخ صغيرة نحو أهداف مجاورة.'],
  ]),
  ...make('survive', [
    ['evade', 'دفعة المراوغة', 'الدفعة السريعة تكسر تتبع الصواريخ القريبة دون شعلات.'],
    ['plate', 'درع تفاعلي', 'يمتص ضربة ثقيلة كاملة، ثم يُعاد شحنه خلال 25 ثانية.'],
    ['repair', 'إصلاح ميداني', 'يُصلح الهيكل حتى نصفه بعد 6 ثوانٍ بعيدًا عن النيران.'],
    ['blind', 'شعلات مُعمية', 'تُفقد الشعلات الأعداء القريبين دقتهم لثوانٍ.'],
    ['laststand', 'الفرصة الأخيرة', 'أول إصابة قاتلة في المهمة تتركك حيًا، مع موجة صد وشعلات.'],
  ]),
  ...make('systems', [
    ['scan', 'نبضة المسح', 'نبضة كل 9 ثوانٍ تكشف الأعداء خلف التلال على الرادار والشاشة.'],
    ['sticky', 'قفل لاصق', 'يبقى القفل ثابتًا خلف الدخان والسواتر لفترة قصيرة.'],
    ['quiet', 'مراوح صامتة', 'الطيران البطيء شبه صامت، فيمكنك التسلل قرب الدوريات.'],
    ['focus', 'لحظة التركيز', 'يتباطأ الزمن عندما يصبح صاروخ على وشك إصابتك.'],
    ['wingman', 'الجناح المرافق', 'درون صغير يطير معك ويُطلق على هدفك.'],
  ]),
];
export const UPGRADE_TUNING = {
  pierceSide: 2, plateMin: 12, plateRecharge: 25, repairDelay: 6, repairRate: 4, repairCap: 0.5,
  scanInterval: 9, scanTime: 4.5, scanRange: 330, quietSpeed: 14, quietFactor: 0.35,
  focusTime: 1.1, focusScale: 0.4, focusCooldown: 14, focusTrigger: 1.1,
  wingInterval: 0.22, wingDamage: 5, wingRange: 150, splitCount: 3, splitRange: 70, laststandInvuln: 2.5, evadeRadius: 90,
};
export const upgradeById = (id: UpgradeId): Upgrade => UPGRADES.find((u) => u.id === id)!;
/** Tiers must be bought in order inside a branch. */
export const canBuy = (id: UpgradeId, owned: ReadonlySet<UpgradeId>, points: number): boolean => {
  const u = upgradeById(id);
  if (owned.has(id) || points < u.cost) return false;
  return UPGRADES.every((o) => o.branch !== u.branch || o.tier >= u.tier || owned.has(o.id));
};
