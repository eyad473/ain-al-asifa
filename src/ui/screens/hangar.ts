import { DRONES, type DroneId } from '../../config/player';
import { type Branch, BRANCHES, canBuy, type Upgrade, UPGRADES } from '../../config/upgrades';
import { clear, h } from '../dom';
import { button, choice, header, type Screen, type Shell } from './shared';

export function hangar(s: Shell): Screen {
  const d = s.store.data, pts = h('span', { class: 'points' }), info = h('div', { class: 'drone-info' }), tree = h('div', { class: 'tree' }), detail = h('div', { class: 'up-detail', 'aria-live': 'polite' });
  let sel: Upgrade = UPGRADES.find((u) => canBuy(u.id, new Set(d.upgrades), d.points)) ?? UPGRADES.find((u) => !d.upgrades.includes(u.id)) ?? UPGRADES[0]!;
  const meter = (name: string, v: number, text: string): HTMLElement => h('div', { class: 'meter' }, h('span', null, name), h('i', { style: `--v:${v.toFixed(2)}` }), h('b', null, text));
  const drone = (): void => { const q = DRONES[d.drone]; clear(info); info.append(h('p', null, q.desc), meter('السرعة', q.speed / 40, String(Math.round(q.speed * 3.6))), meter('الدرع', q.hp / 150, String(q.hp)), meter('الصواريخ', q.missiles / 6, String(q.missiles)), meter('الشعلات', q.flares / 4, String(q.flares)), meter('العنقودية', q.clusters / 2, String(q.clusters))); s.showDrone(d.drone); };
  const draw = (): void => {
    pts.textContent = `${d.points} نقطة`; clear(tree); clear(detail); const own = new Set(d.upgrades);
    for (const b of Object.keys(BRANCHES) as Branch[]) tree.append(h('div', { class: 'branch' }, h('h3', null, BRANCHES[b]), ...UPGRADES.filter((u) => u.branch === b).map((u) => {
      const got = own.has(u.id), can = canBuy(u.id, own, d.points), prev = UPGRADES.every((o) => o.branch !== b || o.tier >= u.tier || own.has(o.id));
      return h('button', { type: 'button', class: `up ${got ? 'got' : can ? 'can' : prev ? '' : 'shut'}`, 'aria-pressed': String(u.id === sel.id), 'data-up': u.id, onclick: () => { s.click(); sel = u; draw(); (tree.querySelector(`[data-up=${u.id}]`) as HTMLElement).focus(); } }, h('span', null, u.name), h('small', null, got ? 'مركّبة' : String(u.cost)));
    })));
    const got = own.has(sel.id), can = canBuy(sel.id, own, d.points), prev = UPGRADES.every((o) => o.branch !== sel.branch || o.tier >= sel.tier || own.has(o.id));
    detail.append(h('div', null, h('h3', null, sel.name), h('p', null, sel.desc)));
    if (got) detail.append(h('span', { class: 'state' }, 'مركّبة على كل الدرونات'));
    else if (can) detail.append(button(`ركّبها مقابل ${sel.cost}`, () => { if (!canBuy(sel.id, new Set(d.upgrades), d.points)) return; d.points -= sel.cost; d.upgrades.push(sel.id); s.store.write(); s.click('checkpoint'); draw(); }, 'primary'));
    else detail.append(h('span', { class: 'state' }, prev ? `ينقصك ${sel.cost - d.points} نقطة` : 'ركّب ما قبلها في الفرع أولًا'));
  };
  drone(); draw();
  return { el: h('section', { class: 'screen panel hangar' }, header(s, 'الحظيرة', pts), h('div', { class: 'hang-grid' },
    h('div', { class: 'hang-drone' }, choice<DroneId>('الدرون', Object.values(DRONES).map((q) => [q.id, q.name] as const), d.drone, (v) => { s.click(); d.drone = v; s.store.write(); drone(); }), info),
    h('div', { class: 'hang-up' }, detail, tree))) };
}
