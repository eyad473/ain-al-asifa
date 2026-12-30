import type { SaveStore } from '../../core/save';
import type { MissionId } from '../../missions/types';
import type { DroneId } from '../../config/player';
import type { NativeApp } from '../../game/native';
import type { Input } from '../input/input';
import { h, icon } from '../dom';

/** What screens may ask of the application. */
export interface Shell {
  store: SaveStore; input: Input; chart: HTMLCanvasElement;
  go(screen: string, arg?: string): void; back(): void;
  play(id: MissionId, resume?: boolean): void;
  applySettings(): void; click(kind?: 'click' | 'back' | 'locked' | 'checkpoint'): void;
  showDrone(id: DroneId): void;
  install: (() => void) | null;
  native: NativeApp | null;
  announce(text: string): void;
}
export interface Screen { el: HTMLElement; destroy?: () => void; onBack?: () => void }

export const button = (label: string, onclick: () => void, cls = ''): HTMLButtonElement => h('button', { type: 'button', class: `btn ${cls}`, onclick }, label);
export const header = (s: Shell, title: string, side: Node | null = null): HTMLElement => h('header', { class: 'bar-top' }, h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'رجوع', onclick: () => { s.click('back'); s.back(); } }, icon('back')), h('h1', null, title), side);
export const stars = (n: number, of = 3): HTMLElement => { const el = h('span', { class: 'stars', role: 'img', 'aria-label': `${n} من ${of} نجوم` }); for (let i = 0; i < of; i++) { const s = icon('star', i < n); if (i < n) s.classList.add('got'); el.append(s); } return el; };
/** Radio-style segmented choice. */
export function choice<T extends string | number>(label: string, list: readonly (readonly [T, string])[], value: T, on: (v: T) => void): HTMLElement {
  const box = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
  for (const [v, name] of list) {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), onclick: () => { for (const o of box.children) o.setAttribute('aria-checked', String(o === b)); on(v); } }, name); box.append(b);
  }
  return box;
}
export const row = (label: string, control: Node, hint = ''): HTMLElement => h('div', { class: 'row' }, h('div', { class: 'row-l' }, h('span', null, label), hint ? h('small', null, hint) : null), control);
export function toggle(label: string, value: boolean, on: (v: boolean) => void, hint = ''): HTMLElement {
  const b = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(value), 'aria-label': label, onclick: () => { value = !value; b.setAttribute('aria-checked', String(value)); on(value); } }, h('i'));
  return row(label, b, hint);
}
export function slider(label: string, value: number, min: number, max: number, step: number, show: (v: number) => string, on: (v: number) => void, hint = ''): HTMLElement {
  const out = h('output', null, show(value)), i = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label });
  const fill = (): void => { i.style.setProperty('--f', `${((Number(i.value) - min) / (max - min)) * 100}%`); }; fill();
  i.addEventListener('input', () => { const v = Number(i.value); out.textContent = show(v); fill(); on(v); });
  return row(label, h('div', { class: 'slide' }, i, out), hint);
}
/** Two-step confirmation inside the button itself, so nothing pops over the game. */
export function confirmButton(label: string, ask: string, run: () => void, cls = ''): HTMLButtonElement {
  let armed = 0; const b = button(label, () => { if (armed) { clearTimeout(armed); armed = 0; b.textContent = label; b.classList.remove('armed'); run(); } else { b.textContent = ask; b.classList.add('armed'); armed = window.setTimeout(() => { armed = 0; b.textContent = label; b.classList.remove('armed'); }, 3500); } }, cls); return b;
}
