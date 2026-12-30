import type { Action, Settings } from '../../config/settings';
import { clamp } from '../../core/math';
import type { Controls } from '../../entities/player';
import { PadInput } from './gamepad';
import { KeyboardMouse } from './keyboard';
import { TouchInput } from './touch';

const MOUSE = 0.0022, TOUCH = 0.0052, PAD_YAW = 2.7, PAD_PITCH = 1.9;
export type Device = 'keys' | 'touch' | 'pad';

/** Some WebViews on phones report no coarse pointer, so inside the app a touch panel is enough. */
export const touchFirst = (): boolean => matchMedia('(pointer: coarse)').matches || ('AndroidApp' in window && navigator.maxTouchPoints > 0);

/** Merges every input device into the simulation's controls. */
export class Input {
  readonly keys: KeyboardMouse; readonly pad = new PadInput(); readonly touch: TouchInput;
  device: Device;
  /** View-side presses the app handles: pause, camera, thermal, missile camera. */
  readonly ui = new Set<Action>();

  constructor(canvas: HTMLElement, private readonly settings: () => Settings, inset: () => { l: number; r: number; t: number; b: number }) {
    this.keys = new KeyboardMouse(canvas, settings); this.touch = new TouchInput(settings, inset);
    this.device = touchFirst() ? 'touch' : 'keys';
    // A finger anywhere, menus included, is proof enough whatever the browser claims.
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { this.device = 'touch'; this.touch.lastUsed = this.keys.fingerAt = performance.now(); } }, { capture: true, passive: true });
  }
  enable(on: boolean): void {
    this.keys.enabled = this.touch.enabled = on; this.keys.release(); this.touch.release(); this.keys.pressed.clear(); this.pad.pressed.clear(); this.keys.dx = this.keys.dy = 0; this.ui.clear();
    if (!on) this.keys.unlock();
  }
  /** `zoom` scales look speed with field of view so aiming feels the same in every camera. */
  sample(c: Controls, dt: number, zoom = 1): void {
    const s = this.settings(), k = this.keys, t = this.touch, p = this.pad; p.poll();
    const latest = Math.max(k.lastUsed, t.lastUsed, p.lastUsed);
    if (latest > 0) this.device = latest === t.lastUsed ? 'touch' : latest === p.lastUsed ? 'pad' : 'keys';
    const on = (a: Action): boolean => k.held.has(a) || t.held.has(a) || p.held.has(a), axis = (a: Action, b: Action): number => (k.held.has(a) ? 1 : 0) - (k.held.has(b) ? 1 : 0);
    c.mx = clamp(axis('right', 'left') + t.mx + p.mx, -1, 1); c.mz = clamp(axis('forward', 'back') - t.my - p.my, -1, 1); c.up = (on('up') ? 1 : 0) - (on('down') ? 1 : 0);
    c.fire = on('fire');
    const inv = s.invertY ? -1 : 1, curve = (v: number): number => v * (0.45 + 0.55 * Math.abs(v));
    c.dyaw -= (k.dx * MOUSE * s.sensitivity + t.dx * TOUCH * s.touchSensitivity + curve(p.lx) * PAD_YAW * s.padSensitivity * dt) * zoom;
    c.dpitch -= (k.dy * MOUSE * s.sensitivity + t.dy * TOUCH * s.touchSensitivity + curve(p.ly) * PAD_PITCH * s.padSensitivity * dt) * zoom * inv;
    k.dx = k.dy = t.dx = t.dy = 0;
    for (const src of [k.pressed, t.pressed, p.pressed]) {
      for (const a of src) { if (a === 'missile') c.missile = true; else if (a === 'cluster') c.cluster = true; else if (a === 'flares') c.flares = true; else if (a === 'boost') c.boost = true; else if (a === 'pause' || a === 'camera' || a === 'thermal' || a === 'missileCam') this.ui.add(a); }
      src.clear();
    }
    // Touch and pad aim get help; the mouse does not need it.
    c.touch = this.device === 'touch'; c.assist = this.device === 'touch' ? s.assist * 0.85 : this.device === 'pad' ? s.assist * 0.7 : 0;
  }
  vibrate(strength: number, ms: number): void {
    if (!this.settings().vibration) return;
    if (this.device === 'pad') this.pad.rumble(Math.min(1, strength), ms);
    else if (this.device === 'touch') try { navigator.vibrate?.(Math.round(ms * Math.min(1, 0.3 + strength))); } catch { /* unsupported */ }
  }
}
