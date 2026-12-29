import type { Action, Settings, TouchButton, TouchSpot } from '../../config/settings';
import { h, icon } from '../dom';

export const TOUCH_NAMES: Record<TouchButton, string> = { fire: 'المدفع', missile: 'صاروخ', cluster: 'عنقودية', flares: 'شعلات', boost: 'دفعة', up: 'صعود', down: 'هبوط', thermal: 'حرارية', camera: 'المنظور' };
const STICK = 58;
/** Screen position of a button centre, kept fully inside the safe area whatever the orientation. */
export function placeSpot(s: TouchSpot, w: number, hgt: number, leftHanded: boolean, inset = { l: 0, r: 0, t: 0, b: 0 }): { x: number; y: number } {
  const r = s.size / 2 + 4, right = (s.side === 0) !== leftHanded;
  const x = right ? w - inset.r - s.dx : inset.l + s.dx, y = hgt - inset.b - s.dy;
  return { x: Math.min(w - inset.r - r, Math.max(inset.l + r, x)), y: Math.min(hgt - inset.b - r, Math.max(inset.t + r, y)) };
}

/** Floating stick on one side, look-drag on the other. A drag that starts on the fire button keeps firing and aims. */
export class TouchInput {
  readonly root = h('div', { class: 'touch', 'aria-hidden': 'true' });
  readonly held = new Set<Action>(); readonly pressed = new Set<Action>();
  mx = 0; my = 0; dx = 0; dy = 0; lastUsed = 0;
  enabled = false;
  readonly buttons = {} as Record<TouchButton, HTMLElement>;
  private readonly badges = {} as Partial<Record<TouchButton, HTMLElement>>;
  private readonly stick = h('div', { class: 'stick' }, h('i')); private readonly knob = this.stick.firstChild as HTMLElement;
  private stickId = -1; private sx = 0; private sy = 0;
  private readonly looks = new Map<number, { x: number; y: number; btn: TouchButton | null }>();

  constructor(private readonly settings: () => Settings, private readonly inset: () => { l: number; r: number; t: number; b: number }) {
    for (const id of Object.keys(TOUCH_NAMES) as TouchButton[]) {
      const b = h('div', { class: `tbtn t-${id}`, 'data-btn': id }, icon(id));
      if (id === 'missile' || id === 'cluster' || id === 'flares') { const n = h('b'); this.badges[id] = n; b.append(n); }
      this.buttons[id] = b; this.root.append(b);
    }
    this.root.append(this.stick); this.stick.hidden = true;
    this.root.addEventListener('pointerdown', (e) => this.down(e)); this.root.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.root.addEventListener(t, (e) => this.up(e));
    this.root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }
  layout(): void {
    const s = this.settings(), w = innerWidth, hg = innerHeight, inset = this.inset();
    this.root.style.setProperty('--op', String(s.touchOpacity));
    for (const id of Object.keys(this.buttons) as TouchButton[]) {
      const t = s.touch[id], p = placeSpot(t, w, hg, s.leftHanded, inset), b = this.buttons[id];
      b.style.cssText = `width:${t.size}px;height:${t.size}px;left:${p.x - t.size / 2}px;top:${p.y - t.size / 2}px`;
    }
  }
  badge(id: TouchButton, n: number, load: number): void {
    const b = this.badges[id]; if (!b) return;
    if (b.textContent !== String(n)) b.textContent = String(n);
    const el = this.buttons[id]; el.classList.toggle('empty', n === 0); el.style.setProperty('--load', load.toFixed(2));
  }
  private down(e: PointerEvent): void {
    if (!this.enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); this.lastUsed = performance.now();
    try { this.root.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const btn = ((e.target as Element).closest?.('[data-btn]') as HTMLElement | null)?.dataset.btn as TouchButton | undefined;
    if (btn) { this.held.add(btn); this.pressed.add(btn); this.buttons[btn].classList.add('on'); this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY, btn }); return; }
    const stickSide = (e.clientX < innerWidth * 0.45) !== this.settings().leftHanded;
    if (stickSide && this.stickId < 0) {
      this.stickId = e.pointerId; this.sx = Math.max(STICK + 8, Math.min(innerWidth - STICK - 8, e.clientX)); this.sy = Math.min(innerHeight - STICK - 8, e.clientY);
      this.stick.hidden = false; this.stick.style.transform = `translate(${this.sx - STICK}px,${this.sy - STICK}px)`; this.move(e);
    } else this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: null });
  }
  private move(e: PointerEvent): void {
    if (e.pointerId === this.stickId) {
      let x = (e.clientX - this.sx) / STICK, y = (e.clientY - this.sy) / STICK; const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      this.knob.style.transform = `translate(${x * STICK * 0.62}px,${y * STICK * 0.62}px)`;
      const d = Math.min(1, m), k = d < 0.12 ? 0 : (d - 0.12) / 0.88 / (d || 1); this.mx = x * k; this.my = y * k; return;
    }
    const l = this.looks.get(e.pointerId); if (!l) return;
    if (l.btn === null || l.btn === 'fire') { this.dx += e.clientX - l.x; this.dy += e.clientY - l.y; }
    l.x = e.clientX; l.y = e.clientY; this.lastUsed = performance.now();
  }
  private up(e: PointerEvent): void {
    if (e.pointerId === this.stickId) { this.stickId = -1; this.mx = this.my = 0; this.stick.hidden = true; return; }
    const l = this.looks.get(e.pointerId); if (!l) return;
    this.looks.delete(e.pointerId);
    if (l.btn && ![...this.looks.values()].some((o) => o.btn === l.btn)) { this.held.delete(l.btn); this.buttons[l.btn].classList.remove('on'); }
  }
  release(): void { this.held.clear(); this.pressed.clear(); this.looks.clear(); this.stickId = -1; this.mx = this.my = this.dx = this.dy = 0; this.stick.hidden = true; for (const b of Object.values(this.buttons)) b.classList.remove('on'); }
}
