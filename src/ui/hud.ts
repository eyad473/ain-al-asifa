import { CLUSTER, FLARES, MISSILE } from '../config/combat';
import { FLIGHT } from '../config/player';
import type { Settings } from '../config/settings';
import { MAP } from '../config/worldmap';
import type { SimEvent } from '../core/events';
import type { Sim } from '../entities/sim';
import type { MissionRunner } from '../missions/runner';
import { h, icon, setText } from './dom';
import type { Input } from './input/input';
import { keyName } from './input/keyboard';
import type { Tones } from './marks';

const PING: Partial<Record<string, number>> = { rifle: 2, rocket: 2.4 };
interface Weapon { root: HTMLElement; count: HTMLElement; key: HTMLElement }

/** Fixed instruments around the edges of the screen. */
export class Hud {
  private readonly goal = h('p', { class: 'goal' }); private readonly prog = h('p', { class: 'prog' }); private readonly say = h('p', { class: 'say', 'aria-live': 'polite' });
  private readonly toast = h('p', { class: 'toast' }); private readonly mod = h('p', { class: 'mod' }); private readonly detect = h('div', { class: 'detect' }, h('span', null, 'رصد الرادار'), h('i')); private readonly warn = h('p', { class: 'warn', role: 'alert' });
  private readonly alt = h('b'); private readonly spd = h('b'); private readonly map = h('canvas', { class: 'minimap', width: 256, height: 256 });
  private readonly hull = h('i'); private readonly hullN = h('b'); private readonly heat = h('i'); private readonly heatBox = h('div', { class: 'bar heat' }, icon('heat'), h('div', null, this.heat)); private readonly hullBox = h('div', { class: 'bar hull' }, icon('hull'), h('div', null, this.hull), this.hullN);
  private readonly boost = h('i');
  readonly weapons = {} as Record<'missile' | 'cluster' | 'flares', Weapon>;
  readonly pause = h('button', { class: 'pausebtn', type: 'button', 'aria-label': 'إيقاف مؤقت' }, icon('pause'));
  readonly root: HTMLElement;
  private sayT = 0; private toastT = 0; private mapAt = 0; private readonly g = this.map.getContext('2d')!;
  tones!: Tones;

  constructor(private readonly input: Input, private readonly settings: () => Settings, private readonly chart: HTMLCanvasElement) {
    const w = (id: 'missile' | 'cluster' | 'flares'): HTMLElement => { const count = h('b'), key = h('kbd'), root = h('div', { class: 'weapon' }, icon(id), count, key); this.weapons[id] = { root, count, key }; return root; };
    this.root = h('div', { class: 'hud' },
      h('div', { class: 'h-goal' }, this.goal, this.prog, this.mod, this.detect, this.say),
      h('div', { class: 'h-map' }, this.map, h('div', { class: 'h-nums' }, h('span', null, 'ارتفاع ', this.alt, ' م'), h('span', null, 'سرعة ', this.spd, ' كم/س'))),
      h('div', { class: 'h-status' }, this.hullBox, this.heatBox, h('div', { class: 'bar boost' }, icon('boost'), h('div', null, this.boost)), h('div', { class: 'h-weapons' }, w('missile'), w('cluster'), w('flares'))),
      this.toast, this.warn, this.pause);
  }
  reset(): void { this.sayT = this.toastT = 0; this.say.textContent = this.toast.textContent = this.warn.textContent = ''; this.toast.classList.remove('on'); this.keys(); }
  keys(): void { const k = this.settings().keys; for (const id of ['missile', 'cluster', 'flares'] as const) this.weapons[id].key.textContent = keyName(k[id]).replace('زر الفأرة ', ''); }
  flash(text: string, time = 2.6): void { this.toast.textContent = text; this.toastT = time; this.toast.classList.add('on'); }

  event(e: SimEvent, run: MissionRunner): void {
    if (e.type === 'say') { this.say.textContent = e.tag; this.sayT = 6.5; }
    else if (e.type === 'checkpoint') this.flash('حُفظ التقدم');
    else if (e.type === 'objective') this.flash(`فات الهدف الاختياري: ${e.tag}`, 3.4);
    else if (e.type === 'wave') this.flash(`الموجة ${e.v}`, 3);
    else if (e.type === 'phase') this.flash(`المرحلة ${e.v}`, 2.6);
    else if (e.type === 'empty') { const el = this.weapons[e.tag as 'missile']?.root; el?.classList.remove('deny'); void el?.offsetWidth; el?.classList.add('deny'); }
    else if (e.type === 'overheat') this.flash('المدفع محموم', 1.4);
    void run;
  }

  update(sim: Sim, run: MissionRunner, dt: number): void {
    const p = sim.player, touch = this.input.device === 'touch';
    this.root.dataset.device = this.input.device;
    setText(this.goal, run.stage.text); setText(this.prog, run.progressText()); setText(this.mod, run.modifier);
    this.detect.hidden = run.detect < 0; if (run.detect >= 0) { (this.detect.lastChild as HTMLElement).style.setProperty('--v', run.detect.toFixed(2)); this.detect.classList.toggle('bad', run.detect > 0.6 || run.detectedOnce); }
    if (this.sayT > 0) { this.sayT -= dt; if (this.sayT <= 0) this.say.textContent = ''; }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toast.classList.remove('on'); }
    setText(this.alt, String(Math.max(0, Math.round(p.agl)))); setText(this.spd, String(Math.round(p.speed * 3.6)));
    const f = Math.max(0, p.hp / p.spec.hp); this.hull.style.setProperty('--v', f.toFixed(3)); setText(this.hullN, String(Math.ceil(p.hp))); this.hullBox.classList.toggle('bad', f < 0.3);
    this.heat.style.setProperty('--v', p.heat.toFixed(3)); this.heatBox.classList.toggle('bad', p.overheated || p.heat > 0.85); this.boost.style.setProperty('--v', String(Math.min(1, 1 - Math.max(0, p.boostAt - sim.time) / FLIGHT.boostCooldown).toFixed(2)));
    const set = (id: 'missile' | 'cluster' | 'flares', n: number, max: number, load: number): void => { const w = this.weapons[id], k = n >= max ? 1 : load; setText(w.count, String(n)); w.root.classList.toggle('empty', n === 0); w.root.style.setProperty('--load', k.toFixed(2)); if (touch) this.input.touch.badge(id, n, k); };
    set('missile', p.missiles, p.spec.missiles, p.missileReload / MISSILE.reload); set('cluster', p.clusters, p.spec.clusters, p.clusterReload / CLUSTER.cooldown); set('flares', p.flares, p.spec.flares, p.flareReload / FLARES.reload);
    let inbound = false, tracked = false;
    for (const m of sim.projectiles) if (m.active && !m.friendly && m.target === -2 && !m.lost) inbound = true;
    for (const u of sim.units) if (u.active && u.alive && u.tell > 0 && (u.kind === 'aa' || u.kind === 'rocket' || u.kind === 'boss')) tracked = true;
    const msg = !p.alive ? '' : inbound ? 'صاروخ قادم' : p.edge > 0 ? 'عُد إلى منطقة العمليات' : tracked ? 'يُقفل عليك' : f < 0.25 ? 'هيكل حرج' : ''; setText(this.warn, msg); this.warn.classList.toggle('on', msg !== '');
    this.mapAt -= dt; if (this.mapAt <= 0) { this.mapAt = 0.05; this.minimap(sim, run); }
  }

  /** Heading-up survey map; contacts are clamped to the rim when out of range. */
  private minimap(sim: Sim, run: MissionRunner): void {
    const g = this.g, S = 256, c = S / 2, p = sim.player, range = 210, k = c / range, m = this.chart.width / MAP.size, T = this.tones;
    g.save(); g.clearRect(0, 0, S, S); g.beginPath(); g.arc(c, c, c - 4, 0, 7); g.clip(); g.fillStyle = '#2a1c10'; g.fillRect(0, 0, S, S);
    g.translate(c, c); g.rotate(p.yaw); g.scale(k / m, k / m); g.drawImage(this.chart, -(p.x + MAP.half) * m, -(p.z + MAP.half) * m); g.restore();
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    const at = (x: number, z: number, rim: boolean): [number, number, boolean] => { const dx = (x - p.x) * k, dz = (z - p.z) * k; let X = dx * cy - dz * sy, Y = dx * sy + dz * cy; const d = Math.hypot(X, Y), lim = c - 14, out = d > lim; if (out && rim) { X *= lim / d; Y *= lim / d; } return [c + X, c + Y, out]; };
    const shape = (x: number, y: number, r: number, foot: boolean, solid: boolean): void => { g.beginPath(); if (foot) g.arc(x, y, r * 0.75, 0, 7); else g.rect(x - r, y - r, r * 2, r * 2); g.lineWidth = 4; g.strokeStyle = 'rgba(20,11,5,.9)'; g.stroke(); if (solid) { g.fillStyle = T.alert; g.fill(); } else { g.lineWidth = 2; g.strokeStyle = T.ink; g.stroke(); } };
    for (const z of run.stage.zones ?? []) { const [x, y] = at(z[0], z[1], false); g.beginPath(); g.arc(x, y, z[2] * k, 0, 7); g.fillStyle = 'rgba(255,240,205,.16)'; g.fill(); g.lineWidth = 2; g.strokeStyle = T.ink; g.setLineDash([7, 6]); g.stroke(); g.setLineDash([]); }
    for (const u of sim.units) { if (!u.active || !u.alive || u.team === 'neutral') continue; if (u.team === 'enemy' && u.spotted <= 0 && u.scanned <= 0) continue; const [x, y, out] = at(u.x, u.z, false); if (out) continue; if (u.team === 'friend') { g.fillStyle = T.ink; g.strokeStyle = '#1c1008'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 7, y + 6); g.lineTo(x - 7, y + 6); g.closePath(); g.fill(); g.stroke(); } else shape(x, y, PING[u.kind] ? 5 : u.kind === 'boss' ? 9 : 6, !!PING[u.kind], u.aware >= 1); }
    for (const q of sim.projectiles) if (q.active && !q.friendly && q.target === -2) { const [x, y] = at(q.x, q.z, true); g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 8, y); g.lineTo(x, y + 9); g.lineTo(x - 8, y); g.closePath(); g.fillStyle = T.alert; g.fill(); }
    if (run.marker.on) { const [x, y] = at(run.marker.x, run.marker.z, true); g.beginPath(); g.arc(x, y, 9, 0, 7); g.lineWidth = 6; g.strokeStyle = 'rgba(20,11,5,.9)'; g.stroke(); g.lineWidth = 3; g.strokeStyle = T.ink; g.stroke(); }
    g.beginPath(); g.moveTo(c, c - 12); g.lineTo(c + 8, c + 9); g.lineTo(c, c + 4); g.lineTo(c - 8, c + 9); g.closePath(); g.lineWidth = 4; g.strokeStyle = '#1c1008'; g.stroke(); g.fillStyle = '#fff6e2'; g.fill();
    g.beginPath(); g.arc(c, c, c - 4, 0, 7); g.lineWidth = 5; g.strokeStyle = '#1c1008'; g.stroke(); g.lineWidth = 2; g.strokeStyle = '#cba66a'; g.stroke();
    const [nx, ny] = [c - sy * (c - 15), c - cy * (c - 15)]; g.font = '700 24px "IBM Plex Sans Arabic"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = '#1c1008'; g.strokeText('ش', nx, ny); g.fillStyle = '#fff6e2'; g.fillText('ش', nx, ny);
  }
}
