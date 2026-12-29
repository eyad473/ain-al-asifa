const list = (root: Element): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('button, input')].filter((e) => e.tabIndex >= 0 && e.offsetParent !== null);
export function focusFirst(root: Element): void { (root.querySelector<HTMLElement>('.primary, .main') ?? list(root)[0])?.focus({ preventScroll: true }); }
/** Spatial navigation: picks the nearest control in the pressed direction. */
export function moveFocus(root: Element, dir: 'Up' | 'Down' | 'Left' | 'Right'): boolean {
  const all = list(root), cur = document.activeElement as HTMLElement | null;
  if (!all.length) return false;
  if (!cur || !root.contains(cur)) { focusFirst(root); return true; }
  if (cur instanceof HTMLInputElement && (dir === 'Left' || dir === 'Right')) { const s = Number(cur.step) || 1; cur.value = String(Number(cur.value) + (dir === 'Left' ? s : -s)); cur.dispatchEvent(new Event('input')); return true; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best: HTMLElement | null = null, score = Infinity;
  for (const e of all) {
    if (e === cur) continue; const b = e.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay, along = dir === 'Up' ? -dy : dir === 'Down' ? dy : dir === 'Left' ? -dx : dx, off = Math.abs(dir === 'Up' || dir === 'Down' ? dx : dy);
    if (along < 4) continue; const s = along + off * 2; if (s < score) { score = s; best = e; }
  }
  best?.focus(); best?.scrollIntoView({ block: 'nearest' }); return best !== null;
}
