import { missionById } from '../../missions';
import type { Award } from '../../missions/progress';
import type { MissionResult } from '../../missions/types';
import { h, mmss } from '../dom';
import { button, confirmButton, type Screen, type Shell, stars } from './shared';

export interface PauseActions { resume(): void; checkpoint: (() => void) | null; restart(): void; settings(): void; quit(): void }
export function pause(s: Shell, title: string, goal: string, a: PauseActions): Screen {
  return { onBack: a.resume, el: h('section', { class: 'screen over', role: 'dialog', 'aria-label': 'إيقاف مؤقت' }, h('div', { class: 'card' }, h('h1', null, title), h('p', null, goal), h('div', { class: 'stack' },
    button('تابع', () => { s.click(); a.resume(); }, 'primary'), a.checkpoint ? button('ارجع إلى نقطة الحفظ', () => { s.click(); a.checkpoint!(); }) : null, confirmButton('أعد المهمة من البداية', 'اضغط مجددًا للإعادة', () => { s.click(); a.restart(); }), button('الإعدادات', () => { s.click(); a.settings(); }), confirmButton('اخرج إلى القائمة', 'اضغط مجددًا للخروج', () => { s.click('back'); a.quit(); })))) };
}
export interface ResultActions { next: (() => void) | null; checkpoint: (() => void) | null; retry(): void; menu(): void }
export function results(s: Shell, r: MissionResult, award: Award, a: ResultActions): Screen {
  const m = missionById(r.id), line = (k: string, v: string): HTMLElement => h('div', { class: 'stat' }, h('dt', null, k), h('dd', null, v));
  return { onBack: a.menu, el: h('section', { class: `screen over result ${r.won ? 'won' : 'lost'}`, role: 'dialog', 'aria-label': 'نتيجة المهمة' }, h('div', { class: 'card wide' },
    h('h1', null, r.won ? 'اكتملت المهمة' : r.reason || 'فشلت المهمة'), h('p', null, m.name, r.id === 'endless' ? ` · بلغت الموجة ${r.wave}` : ''), r.won ? stars(r.stars) : null,
    r.won ? h('ul', { class: 'opts' }, ...m.optional.map((o, i) => h('li', { class: r.optional[i as 0 | 1] ? 'done' : 'miss' }, o.text))) : h('p', { class: 'tip' }, m.tip),
    h('dl', { class: 'stats' }, line('النتيجة', String(r.score)), line('الزمن', mmss(r.time)), line('الدقة', `${Math.round(r.accuracy * 100)}%`), line('أهداف مدمّرة', String(r.kills)), line('ضرر تلقيته', String(r.damage)), line('نقاط الترقية', `\u200e+${r.points}`)),
    award.best && r.score > 0 ? h('p', { class: 'award' }, 'أفضل نتيجة لك في هذه المهمة') : null, ...award.medals.map((x) => h('p', { class: 'award' }, `وسام جديد: ${x.name}`)), award.unlocked ? h('p', { class: 'award' }, `فُتحت مهمة «${missionById(award.unlocked).name}»`) : null,
    h('div', { class: 'actions' }, a.next ? button('المهمة التالية', () => { s.click(); a.next!(); }, 'primary') : null, a.checkpoint ? button('ارجع إلى نقطة الحفظ', () => { s.click(); a.checkpoint!(); }, 'primary') : null, button('أعد المهمة', () => { s.click(); a.retry(); }, a.next || a.checkpoint ? '' : 'primary'), button('الحظيرة', () => { s.click(); s.go('hangar'); }), button('القائمة', () => { s.click('back'); a.menu(); })))) };
}
