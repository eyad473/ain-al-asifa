import { type PerspectiveCamera, Vector3 } from 'three';
import { isInfantry } from '../config/units';
import type { SimEvent } from '../core/events';
import { clamp, wrapAngle } from '../core/math';
import type { Sim } from '../entities/sim';
import type { Unit } from '../entities/unit';
import type { MissionRunner } from '../missions/runner';

export interface Tones { ink: string; mark: string; alert: string; dark: string; dim: string }
export const TONES: Tones = { ink: '#f4e9d2', mark: '#e8c27a', alert: '#ff6a21', dark: 'rgba(24,14,7,.82)', dim: 'rgba(244,233,210,.55)' };
/** Colour-blind set separates by lightness, on top of the shapes that already differ. */
export const TONES_CB: Tones = { ink: '#ffffff', mark: '#ffffff', alert: '#ffd21f', dark: 'rgba(0,0,0,.9)', dim: 'rgba(255,255,255,.65)' };
interface Hurt { a: number; t: number; v: number }

/** Everything drawn over the world: crosshair, lock, target tags, threat arrows. One canvas, redrawn each frame. */
export class Marks {
  readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d')!;
  private w = 1; private h = 1; private dpr = 1;
  private readonly v = new Vector3();
  private readonly hurts: Hurt[] = Array.from({ length: 8 }, () => ({ a: 0, t: 9, v: 0 })); private hurtI = 0;
  private hitT = 9; private hitKind = '';
  tones = TONES; scale = 1; reduce = false; private clock = 0;
  private sx = 0; private sy = 0;

  resize(w: number, h: number): void { this.w = w; this.h = h; this.dpr = Math.min(2, devicePixelRatio || 1); this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr); }
  event(e: SimEvent): void {
    if (e.type === 'hit') { if (this.hitT > 0.09 || e.tag === 'kill') { this.hitT = 0; this.hitKind = e.tag; } }
    else if (e.type === 'hurt' && e.tag !== 'crash') { const o = this.hurts[this.hurtI++ % 8]!; o.a = Math.atan2(-e.dx, -e.dz); o.t = 0; o.v = Math.min(1, e.v / 14); }
  }
  reset(): void { this.hitT = 9; for (const o of this.hurts) o.t = 9; this.g.clearRect(0, 0, this.canvas.width, this.canvas.height); }
  /** Projects a world point; returns false when it is behind the camera. */
  private project(cam: PerspectiveCamera, x: number, y: number, z: number): boolean {
    this.v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); const front = this.v.z < -0.1; this.v.applyMatrix4(cam.projectionMatrix);
    this.sx = (this.v.x * 0.5 + 0.5) * this.w; this.sy = (0.5 - this.v.y * 0.5) * this.h; if (!front) { this.sx = this.w - this.sx; this.sy = this.h - this.sy; }
    return front;
  }
  private text(t: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'center', weight = 600): void {
    const g = this.g; g.font = `${weight} ${Math.round(size * this.scale)}px "IBM Plex Sans Arabic", sans-serif`; g.textAlign = align; g.lineWidth = 3.5; g.strokeStyle = this.tones.dark; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y);
  }
  private path(pts: readonly number[], col: string, fill = true, lw = 2): void {
    const g = this.g; g.beginPath(); for (let i = 0; i < pts.length; i += 2) if (i) g.lineTo(pts[i]!, pts[i + 1]!); else g.moveTo(pts[0]!, pts[1]!); g.closePath();
    g.strokeStyle = this.tones.dark; g.lineWidth = fill ? 3 : lw + 2.5; g.stroke(); if (fill) { g.fillStyle = col; g.fill(); } else { g.strokeStyle = col; g.lineWidth = lw; g.stroke(); }
  }

  draw(sim: Sim, run: MissionRunner, cam: PerspectiveCamera, dt: number, following: boolean): void {
    const g = this.g, p = sim.player; this.clock += dt; this.hitT += dt;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    if (!p.alive) return;
    const blink = this.reduce || Math.floor(this.clock * 7) % 2 === 0;
    for (const u of sim.units) if (u.active && u.alive && u.team !== 'friend') this.unit(sim, u, cam, blink);
    this.objective(run, cam, sim);
    if (!following) { this.lock(sim, cam, blink); this.crosshair(sim); }
    this.threats(sim, cam, blink);
    for (const o of this.hurts) { if (o.t > 1.3) continue; o.t += dt; this.arc(wrapAngle(o.a - p.yaw), 0.34, (1 - o.t / 1.3) * (0.45 + o.v * 0.55)); }
  }
  private get ring(): number { return Math.min(this.w, this.h) * 0.27; }
  /** `rel` 0 is ahead, positive to the left. */
  private arc(rel: number, half: number, alpha: number): void { const g = this.g, a = -Math.PI / 2 - rel; g.globalAlpha = Math.max(0, alpha); g.lineCap = 'butt'; for (const [w, c] of [[9, this.tones.dark], [6, this.tones.alert]] as const) { g.beginPath(); g.arc(this.w / 2, this.h / 2, this.ring, a - half, a + half); g.lineWidth = w; g.strokeStyle = c; g.stroke(); } g.globalAlpha = 1; }

  private unit(sim: Sim, u: Unit, cam: PerspectiveCamera, blink: boolean): void {
    const p = sim.player, seen = u.spotted > 0 || u.scanned > 0, d = Math.hypot(u.x - p.x, u.y - p.y, u.z - p.z), aimed = p.aimUnit === u.id || sim.weapons.lock.target === u.id;
    if (!seen || d > 420 || u.team === 'neutral' && !aimed) return;
    if (!sim.difficulty.markers && !aimed && u.tell <= 0) return;
    if (!this.project(cam, u.x, u.y + u.spec.hy * 2 + 0.7, u.z)) return;
    const x = this.sx, y = this.sy, T = this.tones, foot = isInfantry(u.kind), hot = u.aware >= 1 && u.team === 'enemy', s = foot ? 3.5 : 6;
    if (x < 0 || y < 0 || x > this.w || y > this.h) return;
    // Unaware contacts are hollow, alerted ones solid: shape carries the state, not only colour.
    if (hot) this.path([x - s, y - s * 1.5, x + s, y - s * 1.5, x, y], T.mark); else this.path([x - s, y - s * 1.5, x + s, y - s * 1.5, x, y], T.ink, false, 1.5);
    if (u.tell > 0 && blink) { this.path([x - 13, y - 14, x, y - 34, x + 13, y - 14], T.alert); this.text('!', x, y - 17, 15, '#1c1008', 'center', 700); }
    if (aimed) {
      const w = 46, f = clamp(u.hp / u.maxHp, 0, 1), g = this.g; g.fillStyle = T.dark; g.fillRect(x - w / 2 - 1.5, y - 25.5, w + 3, 7); g.fillStyle = T.ink; g.fillRect(x - w / 2, y - 24, w * f, 4);
      if (!foot || d < 60) this.text(`${u.spec.name} · ${Math.round(d)} م`, x, y - 32, 13, T.ink);
    }
  }
  private objective(run: MissionRunner, cam: PerspectiveCamera, sim: Sim): void {
    const m = run.marker, p = sim.player, T = this.tones; if (!m.on) return;
    // The target tag already says everything when the marker sits on the aimed unit.
    const au = p.aimUnit >= 0 ? sim.units[p.aimUnit] : undefined; if (au?.alive && Math.hypot(au.x - m.x, au.z - m.z) < 4) return;
    const d = Math.hypot(m.x - p.x, m.z - p.z), front = this.project(cam, m.x, m.y + 2, m.z), pad = 46;
    if (front && this.sx > pad && this.sx < this.w - pad && this.sy > pad && this.sy < this.h - pad) {
      if (d < 45) return; const x = this.sx, y = this.sy - 14; this.path([x, y - 9, x + 7, y, x, y + 9, x - 7, y], T.ink, false, 2); this.text(`${Math.round(d)} م`, x, y - 15, 13, T.ink); return;
    }
    // Off-screen: an arrow on an ellipse that stays clear of the crosshair and the corner panels.
    const a = Math.atan2(this.sy - this.h / 2, this.sx - this.w / 2), rx = this.w / 2 - 54, ry = this.h / 2 - Math.max(70, this.h * 0.2), x = this.w / 2 + Math.cos(a) * rx, y = this.h / 2 + Math.sin(a) * ry, c = Math.cos(a), s = Math.sin(a), q = 11;
    this.path([x + c * q, y + s * q, x - c * q - s * q * 0.8, y - s * q + c * q * 0.8, x - c * q * 0.4, y - s * q * 0.4, x - c * q + s * q * 0.8, y - s * q - c * q * 0.8], T.ink); this.text(`${Math.round(d)} م`, x - c * 32, y - s * 26 + 5, 13, T.ink);
  }
  private lock(sim: Sim, cam: PerspectiveCamera, blink: boolean): void {
    const l = sim.weapons.lock;
    for (const [id, pr] of [[l.target, l.progress], [l.second, l.secondProgress]] as const) {
      if (id < 0) continue; const u = sim.units[id]!; if (!u.alive || !this.project(cam, u.x, u.y + u.mid, u.z)) continue;
      const d = Math.hypot(u.x - sim.player.x, u.z - sim.player.z), full = pr >= 1, r = clamp((this.h * u.spec.hz * 0.9) / Math.max(12, d), 15, 80) + (1 - pr) * 30, k = r * 0.42, g = this.g, x = this.sx, y = this.sy, col = full ? this.tones.alert : this.tones.ink;
      for (const [w, c] of [[full ? 5.5 : 4.5, this.tones.dark], [full ? 3 : 2, col]] as const) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { g.moveTo(x + i * r, y + j * (r - k)); g.lineTo(x + i * r, y + j * r); g.lineTo(x + i * (r - k), y + j * r); } g.stroke(); }
      if (full && (blink || this.reduce)) this.text('مقفل', x, y + r + 18, 14, col, 'center', 700);
    }
  }
  private crosshair(sim: Sim): void {
    const g = this.g, x = this.w / 2, y = this.h / 2, p = sim.player, T = this.tones, gap = 7 + p.heat * 5, len = 8, far = p.aimDist > 300;
    for (const [w, c] of [[4, T.dark], [1.8, far ? T.dim : T.ink]] as const) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (const [i, j] of [[1, 0], [-1, 0], [0, 1]] as const) { g.moveTo(x + i * gap, y + j * gap); g.lineTo(x + i * (gap + len), y + j * (gap + len)); } g.stroke(); }
    g.fillStyle = T.dark; g.fillRect(x - 2, y - 2, 4, 4); g.fillStyle = T.ink; g.fillRect(x - 1, y - 1, 2, 2);
    if (p.heat > 0.35) { const a0 = Math.PI / 2, a = p.heat * Math.PI * 0.5; for (const [w, c] of [[6, T.dark], [3, p.overheated || p.heat > 0.8 ? T.alert : T.mark]] as const) { g.beginPath(); g.arc(x, y, 30, a0, a0 + a); g.lineWidth = w; g.strokeStyle = c; g.stroke(); } }
    if (this.hitT < 0.2) {
      const k = 1 - this.hitT / 0.2, kill = this.hitKind === 'kill', r0 = kill ? 9 : 6, r1 = r0 + (kill ? 11 : 6); g.globalAlpha = k;
      if (this.hitKind === 'weak') { g.lineWidth = 2; g.strokeStyle = T.dim; g.beginPath(); g.arc(x, y, 13, 0, 7); g.stroke(); }
      else for (const [w, c] of [[kill ? 5.5 : 4, T.dark], [kill ? 3.2 : 2, this.hitKind === 'crit' ? T.mark : T.ink]] as const) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) { g.moveTo(x + i * r0, y + j * r0); g.lineTo(x + i * r1, y + j * r1); } g.stroke(); }
      g.globalAlpha = 1;
    }
  }
  private threats(sim: Sim, cam: PerspectiveCamera, blink: boolean): void {
    const p = sim.player, T = this.tones;
    for (const m of sim.projectiles) {
      if (!m.active || m.friendly || (m.kind !== 'sam' && m.kind !== 'rocket') || m.lost) continue;
      const d = Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z); if (d > 420) continue;
      if (this.project(cam, m.x, m.y, m.z) && this.sx > 20 && this.sx < this.w - 20 && this.sy > 20 && this.sy < this.h - 20) { const x = this.sx, y = this.sy, r = 14; this.path([x, y - r, x + r, y, x, y + r, x - r, y], T.alert, false, 2.5); this.text(`${Math.round(d)}`, x, y - r - 6, 13, T.alert); }
      const a = -Math.PI / 2 - wrapAngle(Math.atan2(-(m.x - p.x), -(m.z - p.z)) - p.yaw), R = this.ring + 18, q = d < 90 ? 15 : 11, x = this.w / 2 + Math.cos(a) * R, y = this.h / 2 + Math.sin(a) * R, c = Math.cos(a), s = Math.sin(a);
      if (blink || d > 140) this.path([x + c * q, y + s * q, x - s * q, y + c * q, x + s * q, y - c * q], T.alert);
    }
  }
}
