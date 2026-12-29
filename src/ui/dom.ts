type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown> & { class?: string; onclick?: (e: MouseEvent) => void };

/** Tiny element builder: properties, `data-*`/`aria-*` attributes, `on*` handlers and children. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') el.style.cssText = String(v);
    else if (k.includes('-') || k === 'role' || k === 'for' || k === 'list') el.setAttribute(k, String(v));
    else (el as unknown as Record<string, unknown>)[k] = v;
  }
  for (const c of kids) if (c) el.append(c);
  return el;
}
export const clear = (el: Element): void => { while (el.firstChild) el.firstChild.remove(); };
/** Text that only touches the DOM when it changes. */
export const setText = (el: HTMLElement, t: string): void => { if (el.textContent !== t) el.textContent = t; };
export const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const NS = 'http://www.w3.org/2000/svg';
/** Single-colour line icons on a 24-unit grid. */
export const ICONS: Record<string, string> = {
  fire: 'M4 12h9M4 8.5h6M4 15.5h6M16 12l5-3.5M16 12l5 3.5M16 12h5', missile: 'M20 4c-5 0-9 3-12 7l-4 1 3 1 4 4 1 3 1-4c4-3 7-7 7-12zM7 17l-3 3', cluster: 'M12 3v5M7 8h10l-2 5H9zM7 17v.01M12 18v.01M17 17v.01M9.5 21v.01M14.5 21v.01',
  flares: 'M12 3v6M12 15v6M3 12h6M15 12h6M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3', boost: 'M5 6l6 6-6 6M12 6l6 6-6 6', up: 'M12 19V6M6 11l6-6 6 6', down: 'M12 5v13M6 13l6 6 6-6',
  thermal: 'M2 12c4-6 16-6 20 0-4 6-16 6-20 0zM12 9v6M9 12h6', camera: 'M4 8h11v9H4zM15 11l5-3v9l-5-3', pause: 'M8 5v14M16 5v14', star: 'M12 3l2.7 6 6.3.6-4.8 4.2 1.5 6.4L12 16.8 6.300 20.200l1.500-6.400L3 9.600l6.300-.6z',
  hull: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', heat: 'M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-6 1-10z', lock: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M12 9.500v5M9.500 12h5', back: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18',
};
export function icon(name: string, fill = false): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.classList.add('icon'); if (fill) s.classList.add('fill');
  p.setAttribute('d', ICONS[name] ?? ''); s.append(p); return s;
}
