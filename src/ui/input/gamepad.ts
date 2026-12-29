import type { Action } from '../../config/settings';

/** Standard mapping: triggers fire, bumpers handle flares and boost, face buttons the rest. */
const BUTTONS: readonly (readonly [number, Action])[] = [[7, 'fire'], [6, 'missile'], [5, 'flares'], [4, 'boost'], [0, 'up'], [1, 'down'], [2, 'cluster'], [3, 'thermal'], [11, 'camera'], [10, 'missileCam'], [9, 'pause']];
export const PAD_HELP: readonly (readonly [string, string])[] = [['العصا اليسرى', 'الحركة'], ['العصا اليمنى', 'التصويب'], ['RT', 'المدفع'], ['LT', 'صاروخ'], ['RB', 'شعلات'], ['LB', 'دفعة سريعة'], ['A / B', 'صعود / هبوط'], ['X', 'قذيفة عنقودية'], ['Y', 'الكاميرا الحرارية'], ['R3', 'تبديل المنظور'], ['L3', 'كاميرا الصاروخ'], ['Start', 'إيقاف مؤقت']];
const dead = (x: number, y: number): [number, number] => { const m = Math.hypot(x, y); if (m < 0.16) return [0, 0]; const k = Math.min(1, (m - 0.16) / 0.8) / m; return [x * k, y * k]; };

export class PadInput {
  readonly held = new Set<Action>(); readonly pressed = new Set<Action>();
  mx = 0; my = 0; lx = 0; ly = 0;
  connected = false; lastUsed = 0;
  onLost: (() => void) | null = null;
  constructor() { addEventListener('gamepaddisconnected', () => { this.held.clear(); this.mx = this.my = this.lx = this.ly = 0; if (this.connected) this.onLost?.(); this.connected = false; }); }
  poll(): void {
    let pad: Gamepad | null = null;
    try { for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.mapping === 'standard') { pad = p; break; } } catch { return; }
    this.connected = pad !== null;
    if (!pad) return;
    [this.mx, this.my] = dead(pad.axes[0] ?? 0, pad.axes[1] ?? 0); [this.lx, this.ly] = dead(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    for (const [i, a] of BUTTONS) {
      const b = pad.buttons[i], on = !!b && (b.pressed || b.value > 0.35);
      if (on && !this.held.has(a)) { this.held.add(a); this.pressed.add(a); } else if (!on) this.held.delete(a);
    }
    if (this.held.size || this.mx || this.my || this.lx || this.ly) this.lastUsed = performance.now();
  }
  rumble(strong: number, ms: number): void {
    try { const p = navigator.getGamepads?.().find((g) => g?.connected); void p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.7 })?.catch(() => undefined); } catch { /* optional hardware */ }
  }
}
