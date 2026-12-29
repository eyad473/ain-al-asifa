import { DEFAULT_TOUCH, TOUCH_SIZE, type TouchButton } from '../../config/settings';
import { clear, h } from '../dom';
import { TOUCH_NAMES } from '../input/touch';
import { button, type Screen, type Shell, slider } from './shared';

/** Moves the real touch buttons around, so what you see is exactly what you get in play. */
export function touchEditor(s: Shell): Screen {
  const d = s.store.data.settings, t = s.input.touch, panel = h('div', { class: 'edit-panel' });
  let sel: TouchButton = 'fire', drag: { id: number; x: number; y: number } | null = null;
  const box = h('div', { class: 'edit-stage' }); t.enabled = false; box.append(t.root); t.root.classList.add('editing');
  const mark = (): void => { t.layout(); for (const [id, b] of Object.entries(t.buttons)) b.classList.toggle('sel', id === sel); };
  const draw = (): void => { clear(panel); panel.append(h('h2', null, TOUCH_NAMES[sel]), slider('الحجم', d.touch[sel].size, TOUCH_SIZE.min, TOUCH_SIZE.max, 2, (v) => String(v), (v) => { d.touch[sel].size = v; mark(); s.store.write(); }), slider('وضوح الأزرار', d.touchOpacity, 0.25, 1, 0.05, (v) => `${Math.round(v * 100)}%`, (v) => { d.touchOpacity = v; mark(); s.store.write(); }), h('div', { class: 'actions' }, button('تم', () => { s.click('back'); s.back(); }, 'primary'), button('الوضع الأصلي', () => { s.click(); d.touch = structuredClone(DEFAULT_TOUCH); d.touchOpacity = 0.75; s.store.write(); mark(); draw(); }))); };
  const down = (e: PointerEvent): void => { const b = (e.target as Element).closest('[data-btn]') as HTMLElement | null; if (!b) return; sel = b.dataset.btn as TouchButton; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; box.setPointerCapture(e.pointerId); mark(); draw(); };
  const move = (e: PointerEvent): void => {
    if (!drag || drag.id !== e.pointerId) return; const q = d.touch[sel], right = (q.side === 0) !== d.leftHanded, r = q.size / 2 + 4;
    q.dx = Math.min(innerWidth - r, Math.max(r, q.dx + (e.clientX - drag.x) * (right ? -1 : 1))); q.dy = Math.min(innerHeight - r, Math.max(r, q.dy - (e.clientY - drag.y)));
    // Crossing the middle re-anchors to the nearer corner, so the button stays put after rotation.
    if (q.dx > innerWidth / 2 + 6) { q.side = q.side === 0 ? 1 : 0; q.dx = innerWidth - q.dx; }
    drag.x = e.clientX; drag.y = e.clientY; mark();
  };
  const up = (): void => { if (drag) { drag = null; s.store.write(); } };
  box.addEventListener('pointerdown', down); box.addEventListener('pointermove', move); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  mark(); draw(); addEventListener('resize', mark);
  return { el: h('section', { class: 'screen edit' }, box, panel), destroy: () => { removeEventListener('resize', mark); t.root.classList.remove('editing'); for (const b of Object.values(t.buttons)) b.classList.remove('sel'); t.root.remove(); } };
}
