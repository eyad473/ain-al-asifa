import { MISSIONS, missionById } from '../../missions';
import { isUnlocked, MEDALS, totalStars } from '../../missions/progress';
import type { MissionDef, MissionId } from '../../missions/types';
import { DIFFICULTIES, type DifficultyId } from '../../config/player';
import type { TimeOfDay } from '../../config/conditions';
import { UNITS, type UnitKind } from '../../config/units';
import { MAP } from '../../config/worldmap';
import { MISSION_ORDER } from '../../core/save';
import { clear, h, mmss } from '../dom';
import { button, choice, header, type Screen, type Shell, stars } from './shared';

export const TIME_NAMES: Record<TimeOfDay, string> = { dawn: 'فجر', noon: 'ظهيرة', sunset: 'غروب', night: 'ليل', storm: 'عاصفة رملية' };

export function title(s: Shell): Screen {
  const d = s.store.data, r = d.resume, open = MISSION_ORDER.find((id) => isUnlocked(d, id) && !d.missions[id]?.won) ?? 'endless';
  const nav = h('nav', { class: 'title-nav' });
  const item = (t: string, sub: string, f: () => void, main = false): void => { nav.append(h('button', { type: 'button', class: main ? 'item main' : 'item', onclick: () => { s.click(); f(); } }, h('span', null, t), sub ? h('small', null, sub) : null)); };
  if (r) item('تابع المهمة', `${missionById(r.id).name}، من آخر نقطة حفظ`, () => s.play(r.id, true), true);
  else item(d.stats.missions ? 'المهمة التالية' : 'ابدأ', missionById(open).name, () => s.go('campaign', open), true);
  item('الحملة', `${totalStars(d)} من 24 نجمة`, () => s.go('campaign')); item('الحظيرة', `${d.points} نقطة`, () => s.go('hangar')); item('السجل', `${d.medals.length} من ${MEDALS.length} وسامًا`, () => s.go('record')); item('الإعدادات', '', () => s.go('settings'));
  if (s.native?.pending) { const n = s.native; item('حدّث اللعبة', n.status, () => n.install()); }
  if (s.install) { const go = s.install; item('ثبّت اللعبة على جهازك', '', go); }
  return { el: h('section', { class: 'screen title' }, h('div', { class: 'title-box' }, h('h1', { class: 'logo' }, 'عين ', h('span', null, 'العاصفة')), nav, s.store.persistent ? null : h('p', { class: 'note' }, 'المتصفح يمنع الحفظ، لذلك سيضيع تقدمك عند إغلاق الصفحة.'))), onBack: () => undefined };
}

export function campaign(s: Shell, first?: string): Screen {
  const d = s.store.data, list = h('div', { class: 'mission-list', role: 'listbox', 'aria-label': 'المهام' }), info = h('div', { class: 'mission-info' }), map = h('div', { class: 'chart' });
  const chart = h('canvas', { width: s.chart.width, height: s.chart.height, 'aria-hidden': 'true' }); chart.getContext('2d')!.drawImage(s.chart, 0, 0); map.append(chart);
  let sel: MissionId = (first as MissionId) ?? [...MISSION_ORDER].reverse().find((id) => isUnlocked(d, id) && !d.missions[id]?.won) ?? 'takeoff';
  const items = new Map<MissionId, HTMLElement>(), pins = new Map<MissionId, HTMLElement>();
  const pick = (m: MissionDef): void => {
    sel = m.id; for (const [id, el] of items) el.setAttribute('aria-selected', String(id === sel)); for (const [id, el] of pins) el.classList.toggle('on', id === sel);
    const open = isUnlocked(d, m.id), r = d.missions[m.id]; clear(info);
    info.append(h('div', { class: 'mi-head' }, h('h2', null, m.name), h('span', { class: 'tod' }, TIME_NAMES[m.tod])));
    if (!open) { info.append(h('p', null, m.id === 'endless' ? 'تُفتح بعد إكمال «صيد ليلي».' : `تُفتح بعد إكمال «${MISSIONS[m.index - 2]!.name}».`)); return; }
    info.append(h('p', null, m.brief), h('p', { class: 'tip' }, m.tip), h('ul', { class: 'opts' }, ...m.optional.map((o) => h('li', null, o.text))));
    if (r?.plays) info.append(h('p', { class: 'best' }, `أفضل نتيجة ${r.score}`, m.id === 'endless' ? ` · الموجة ${r.wave}` : r.time ? ` · أسرع وقت ${mmss(r.time)}` : '', ` · ${DIFFICULTIES[r.difficulty].name}`));
    const why = h('small', { class: 'hint' }, DIFFICULTIES[d.difficulty].desc);
    info.append(h('div', { class: 'diff' }, h('span', null, 'الصعوبة'), choice<DifficultyId>('الصعوبة', Object.values(DIFFICULTIES).map((q) => [q.id, q.name] as const), d.difficulty, (v) => { s.click(); d.difficulty = v; s.store.write(); why.textContent = DIFFICULTIES[v].desc; }), why));
    const act = h('div', { class: 'actions' }, button('أقلع', () => { s.click(); s.play(m.id); }, 'primary'));
    if (d.resume?.id === m.id) act.append(button('تابع من نقطة الحفظ', () => { s.click(); s.play(m.id, true); }));
    info.append(act);
  };
  for (const m of MISSIONS) {
    const open = isUnlocked(d, m.id), r = d.missions[m.id];
    const b = h('button', { type: 'button', class: open ? 'mission' : 'mission shut', role: 'option', onclick: () => { s.click(); pick(m); } }, h('b', null, String(m.index)), h('span', null, m.name), open ? stars(r?.stars ?? 0) : h('small', null, 'مغلقة')); items.set(m.id, b); list.append(b);
    const pin = h('button', { type: 'button', class: open ? 'pin' : 'pin shut', tabIndex: -1, 'aria-label': m.name, style: `left:${((m.start[0] + MAP.half) / MAP.size) * 100}%;top:${((m.start[2] + MAP.half) / MAP.size) * 100}%`, onclick: () => { s.click(); pick(m); } }, String(m.index)); pins.set(m.id, pin); map.append(pin);
  }
  pick(missionById(sel));
  return { el: h('section', { class: 'screen panel campaign' }, header(s, 'الحملة', h('button', { type: 'button', class: 'btn small', onclick: () => { s.click(); s.go('hangar'); } }, 'الحظيرة')), h('div', { class: 'camp-grid' }, list, info, map)) };
}

export function recordScreen(s: Shell): Screen {
  const d = s.store.data, t = d.stats, pc = (a: number, b: number): string => (b ? `${Math.round((a / b) * 100)}%` : 'لا يوجد');
  const st = (k: string, v: string | number): HTMLElement => h('div', { class: 'stat' }, h('dt', null, k), h('dd', null, String(v)));
  const kinds = (Object.entries(t.byKind) as [UnitKind, number][]).filter(([k, n]) => n > 0 && k !== 'target').sort((a, b) => b[1] - a[1]);
  return { el: h('section', { class: 'screen panel' }, header(s, 'السجل'), h('div', { class: 'scroll rec' },
    h('h2', null, 'الأوسمة'), h('ul', { class: 'medals' }, ...MEDALS.map((m) => h('li', { class: d.medals.includes(m.id) ? 'got' : '' }, h('b', null, m.name), h('span', null, m.desc)))),
    h('h2', null, 'الإحصاءات'), h('dl', { class: 'stats' }, st('مهام مكتملة', `${t.wins} من ${t.missions}`), st('زمن الطيران', mmss(t.seconds)), st('أهداف مدمّرة', t.kills), st('دقة المدفع', pc(t.hits, t.shots)), st('إصابات الصواريخ', pc(t.missileHits, t.missiles)), st('صواريخ أفلتَّ منها', t.dodged)),
    kinds.length ? h('h2', null, 'الأهداف حسب النوع') : null, kinds.length ? h('dl', { class: 'stats' }, ...kinds.map(([k, n]) => st(UNITS[k].name, n))) : null)) };
}
