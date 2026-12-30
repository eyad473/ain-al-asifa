import type { Action, Settings } from '../../config/settings';

/** Keyboard and mouse. Produces held actions, one-shot presses and look deltas. */
export class KeyboardMouse {
  readonly held = new Set<Action>();
  readonly pressed = new Set<Action>();
  dx = 0; dy = 0;
  enabled = false;
  /** Set while the remap screen waits for a key. */
  capture: ((code: string | null) => void) | null = null;
  lastUsed = 0;
  /** Browsers replay a tap as mouse events; those are not a mouse. */
  fingerAt = -1e9;
  onLockLost: (() => void) | null = null;
  private dragging = false; private wanted = false; private leaving = false;

  constructor(private readonly target: HTMLElement, private readonly settings: () => Settings) {
    addEventListener('keydown', (e) => this.key(e, true)); addEventListener('keyup', (e) => this.key(e, false));
    target.addEventListener('mousedown', (e) => { if (!this.enabled || performance.now() - this.fingerAt < 1500) return; e.preventDefault(); this.lastUsed = performance.now(); if (!this.locked) { this.dragging = true; this.lock(); if (this.wanted) return; } this.button(e.button, true); });
    addEventListener('mousedown', (e) => { if (this.capture) { e.preventDefault(); e.stopPropagation(); this.finish(`Mouse${e.button}`); } }, true);
    addEventListener('mouseup', (e) => { this.dragging = false; this.button(e.button, false); });
    addEventListener('mousemove', (e) => { if (!this.enabled || !(this.locked || this.dragging)) return; this.lastUsed = performance.now(); if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) { this.dx += e.movementX; this.dy += e.movementY; } });
    addEventListener('contextmenu', (e) => { if (this.enabled || this.capture) e.preventDefault(); });
    addEventListener('blur', () => this.release());
    document.addEventListener('pointerlockchange', () => { if (this.locked) { this.wanted = false; this.dragging = false; } else { const own = this.leaving; this.leaving = false; this.release(); if (this.enabled && !own) this.onLockLost?.(); } });
    document.addEventListener('pointerlockerror', () => { this.wanted = false; });
  }
  get locked(): boolean { return document.pointerLockElement === this.target; }
  /** Pointer lock can be refused (or missing); dragging with a held button still aims. */
  lock(): void {
    if (this.locked || typeof this.target.requestPointerLock !== 'function') return;
    this.wanted = true;
    try { const r = this.target.requestPointerLock() as unknown; if (r instanceof Promise) r.catch(() => { this.wanted = false; }); } catch { this.wanted = false; }
  }
  unlock(): void { if (!this.locked) return; this.leaving = true; document.exitPointerLock(); }
  release(): void { this.held.clear(); this.dragging = false; }
  private finish(code: string | null): void { const f = this.capture; this.capture = null; f?.(code); }
  private button(b: number, down: boolean): void { this.apply(`Mouse${b}`, down); }
  private key(e: KeyboardEvent, down: boolean): void {
    if (this.capture && down) { e.preventDefault(); e.stopPropagation(); this.finish(e.code === 'Escape' ? null : e.code); return; }
    if (!this.enabled) return;
    if (this.apply(e.code, down, e.repeat)) { e.preventDefault(); this.lastUsed = performance.now(); }
  }
  private apply(code: string, down: boolean, repeat = false): boolean {
    const keys = this.settings().keys; let hit = false;
    for (const a of Object.keys(keys) as Action[]) {
      if (keys[a] !== code) continue;
      hit = true;
      if (down) { if (!repeat && this.enabled) { this.held.add(a); this.pressed.add(a); } } else this.held.delete(a);
    }
    return hit;
  }
}
const NAMES: Record<string, string> = { Space: 'مسافة', ControlLeft: 'Ctrl', ControlRight: 'Ctrl يمين', ShiftLeft: 'Shift', ShiftRight: 'Shift يمين', AltLeft: 'Alt', Escape: 'Esc', Enter: 'Enter', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: 'زر الفأرة الأيسر', Mouse1: 'زر الفأرة الأوسط', Mouse2: 'زر الفأرة الأيمن', Mouse3: 'زر الفأرة 4', Mouse4: 'زر الفأرة 5' };
export const keyName = (code: string): string => NAMES[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
