import { WebGLRenderer } from 'three';
import { AudioEngine } from '../audio/engine';
import { GameAudio } from '../audio/gameAudio';
import { Music } from '../audio/music';
import type { DroneId } from '../config/player';
import { QUALITY, type QualityId } from '../config/quality';
import { STEP } from '../core/loop';
import { MISSION_ORDER, type Resume, SaveStore } from '../core/save';
import { makeStorage } from '../core/storage';
import { isUnlocked, record } from '../missions/progress';
import type { MissionId } from '../missions/types';
import { Governor, guessQuality } from '../render/governor';
import { Stage } from '../render/stage';
import { clear, h } from '../ui/dom';
import { Hud } from '../ui/hud';
import { Input } from '../ui/input/input';
import { paintMap } from '../ui/mapImage';
import { Marks, TONES, TONES_CB } from '../ui/marks';
import { focusFirst, moveFocus } from '../ui/focus';
import { hangar } from '../ui/screens/hangar';
import { campaign, recordScreen, title } from '../ui/screens/menu';
import { pause, results } from '../ui/screens/play';
import { settings } from '../ui/screens/settings';
import type { Screen, Shell } from '../ui/screens/shared';
import { touchEditor } from '../ui/screens/touchEditor';
import { World } from '../world/world';
import { MenuScene } from './menuScene';
import { NativeApp } from './native';
import { Session } from './session';

export type Mode = 'menu' | 'playing' | 'paused' | 'countdown' | 'ending' | 'results';
const END_DELAY = 2.8;

/** Ties the simulation, the view, sound and screens together and owns the frame loop. */
export class App implements Shell {
  readonly store: SaveStore; readonly input: Input; readonly chart: HTMLCanvasElement;
  readonly world = new World(); readonly audio = new AudioEngine(); readonly sound = new GameAudio(this.audio); readonly music = new Music(this.audio);
  renderer!: WebGLRenderer; stage!: Stage; governor!: Governor;
  readonly marks = new Marks(); readonly hud: Hud; readonly ui = h('div', { class: 'ui' }); private readonly live = h('div', { class: 'sr', 'aria-live': 'polite' }); private readonly count = h('div', { class: 'count', 'aria-hidden': 'true' });
  mode: Mode = 'menu'; session: Session | null = null; menu: MenuScene; install: (() => void) | null = null;
  private screen: Screen | null = null; private stack: [string, string?][] = []; private last = 0; private menuAcc = 0; private countT = 0; private endT = 0; private dirty = true; private qualityId: QualityId = 'medium';
  private lock: WakeLockSentinel | null = null; private hidden = false; private padHeld = new Set<number>();
  /** Turned off by tests that drive frames themselves. */
  auto = true;
  readonly frameTimes: number[] = [];

  readonly native = NativeApp.find(window as never);

  constructor(private readonly canvas: HTMLCanvasElement, private readonly root: HTMLElement) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.store = new SaveStore(makeStorage(), calm); this.chart = paintMap(this.world);
    this.input = new Input(canvas, () => this.store.data.settings, () => this.insets()); this.hud = new Hud(this.input, () => this.store.data.settings, this.chart);
    this.menu = new MenuScene(this.world, this.store.data.drone);
    root.append(this.marks.canvas, this.input.touch.root, this.hud.root, this.count, this.ui, this.live);
    this.createRenderer(); this.applySettings(); this.wire(); this.toMenu('title'); this.resize();
  }
  // ---- setup ---------------------------------------------------------------------------------------------------
  private createRenderer(): void {
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false, depth: false });
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
  }
  private autoQuality(): QualityId {
    const gl = this.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    return guessQuality(name, matchMedia('(pointer: coarse)').matches, (navigator as { deviceMemory?: number }).deviceMemory ?? 8, navigator.hardwareConcurrency || 4);
  }
  private buildStage(id: QualityId): void {
    const old = this.stage as Stage | undefined, rig = old?.rig; old?.dispose();
    this.qualityId = id; this.stage = new Stage(this.renderer, this.world, QUALITY[id]); this.governor = new Governor(QUALITY[id].minScale); this.audio.hrtf = QUALITY[id].hrtf;
    if (rig) { this.stage.rig.mode = rig.mode; this.stage.thermal = old!.thermal; }
    this.stage.setLighting(this.session?.run.def.tod ?? 'sunset'); this.resize();
  }
  applySettings(): void {
    const s = this.store.data.settings, want = s.quality === 'auto' ? this.autoQuality() : s.quality;
    if (!(this.stage as Stage | undefined) || want !== this.qualityId) this.buildStage(want);
    this.audio.setVolumes(s.sfx, s.music); this.stage.reduceFlash = s.reduceFlash; this.stage.rig.shakeScale = s.reduceMotion ? 0.2 : 1;
    const doc = document.documentElement; doc.style.setProperty('--text', String(s.textSize)); doc.classList.toggle('calm', s.reduceMotion); doc.classList.toggle('cb', s.colorblind); doc.classList.toggle('lefty', s.leftHanded);
    this.marks.tones = this.hud.tones = s.colorblind ? TONES_CB : TONES; this.marks.scale = s.textSize; this.marks.reduce = s.reduceFlash; this.hud.keys(); this.input.touch.layout(); this.dirty = true;
  }
  private insets(): { l: number; r: number; t: number; b: number } { const c = getComputedStyle(this.root), v = (k: string): number => parseFloat(c.getPropertyValue(k)) || 0; return { l: v('padding-left'), r: v('padding-right'), t: v('padding-top'), b: v('padding-bottom') }; }
  resize(): void { const w = innerWidth, hg = innerHeight; if (!w || !hg) return; this.stage.resize(w, hg); this.marks.resize(w, hg); this.input.touch.layout(); this.dirty = true; }

  private wire(): void {
    addEventListener('resize', () => this.resize());
    const unlock = (): void => { this.audio.unlock(); };
    for (const t of ['pointerdown', 'keydown', 'touchend'] as const) addEventListener(t, unlock, { passive: true });
    this.audio.onReady = () => { this.applySettings(); this.music.start(this.session ? 'game' : 'menu'); };
    document.addEventListener('visibilitychange', () => { this.hidden = document.hidden; if (document.hidden) { this.pause(); this.store.write(); this.audio.suspend(); } else { this.audio.resume(); this.last = 0; if (this.mode === 'playing') void this.keepAwake(true); } });
    addEventListener('blur', () => this.pause()); // Ctrl (descend) with W closes the tab in most browsers, so ask before a flight is thrown away.
    addEventListener('beforeunload', (e) => { if (this.mode === 'playing' && this.input.device === 'keys') { this.store.write(); e.preventDefault(); } });
    addEventListener('pagehide', () => this.store.write());
    this.input.keys.onLockLost = () => this.pause(); this.input.pad.onLost = () => this.pause(); this.hud.pause.addEventListener('click', () => this.pause());
    addEventListener('keydown', (e) => { if (this.input.keys.capture || this.mode === 'playing') return; if (e.code === 'Escape') { e.preventDefault(); this.back(); } else if (e.code.startsWith('Arrow') && !(e.target instanceof HTMLInputElement)) { if (moveFocus(this.ui, e.code.slice(5) as 'Up')) e.preventDefault(); } });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.pause(); this.auto = false; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.auto = true; this.buildStage(this.qualityId); });
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); const p = e as Event & { prompt(): Promise<unknown> }; this.install = () => { this.install = null; void p.prompt().catch(() => undefined); this.refreshTitle(); }; this.refreshTitle(); });
    // The Android back key: false lets the shell send the game to the background.
    (window as { appBack?: () => boolean }).appBack = () => { if (this.mode === 'playing' || this.mode === 'countdown') this.pause(); else if (this.mode === 'menu' && this.stack.length < 2) return false; else this.back(); return true; };
    addEventListener('appinstalled', () => { this.install = null; this.refreshTitle(); });
  }
  private refreshTitle(): void { if (this.mode === 'menu' && this.stack.length === 1) this.show('title'); }

  // ---- screens -------------------------------------------------------------------------------------------------
  click(kind: 'click' | 'back' | 'locked' | 'checkpoint' = 'click'): void { this.audio.play(kind, { gain: kind === 'click' || kind === 'back' ? 0.16 : 0.3, prio: 5 }); }
  announce(text: string): void { this.live.textContent = ''; this.live.textContent = text; this.hud.flash(text); }
  private mount(s: Screen | null): void {
    // A button still down from play must be released before it can act on a screen.
    if (this.mode !== 'menu') for (let i = 0; i < 17; i++) this.padHeld.add(i);
    this.screen?.destroy?.(); clear(this.ui); this.screen = s; if (s) { this.ui.append(s.el); if (this.input.device !== 'touch') focusFirst(this.ui); } this.root.dataset.mode = this.mode; }
  private show(name: string, arg?: string): void {
    if (this.native) this.native.onChange = () => this.refreshTitle();
    this.menu.hangar = name === 'hangar' && this.mode === 'menu';
    const make: Record<string, () => Screen> = { title: () => title(this), campaign: () => campaign(this, arg), hangar: () => hangar(this), record: () => recordScreen(this), settings: () => settings(this), touch: () => touchEditor(this), pause: () => this.pauseScreen() };
    const s = make[name]!(); this.mount(s); this.root.dataset.screen = name;
    if (name === 'touch') this.root.classList.add('editing-touch'); else { this.root.classList.remove('editing-touch'); if (!this.input.touch.root.isConnected) this.marks.canvas.after(this.input.touch.root); }
  }
  go(name: string, arg?: string): void { if (this.mode === 'results') { this.toMenu('title'); } this.stack.push([name, arg]); this.show(name, arg); }
  back(): void {
    if (this.stack.length > 1) { this.stack.pop(); const [n, a] = this.stack[this.stack.length - 1]!; this.show(n, a); return; }
    this.screen?.onBack?.();
  }
  showDrone(id: DroneId): void { this.menu.setDrone(id); }
  toMenu(name: string): void {
    this.endSession(); this.marks.reset(); this.mode = 'menu'; this.stack = [[name]]; this.stage.reset(); this.stage.thermal = false; this.stage.rig.orbit = false; this.stage.rig.mode = 'chase'; this.stage.setLighting('sunset');
    this.menu.setDrone(this.store.data.drone); this.show(name); this.music.start('menu'); this.music.mode = 'menu'; this.music.intensity(0);
  }

  // ---- play ----------------------------------------------------------------------------------------------------
  play(id: MissionId, resume = false): void {
    const d = this.store.data, r: Resume | null = resume && d.resume?.id === id ? d.resume : null;
    if (r) this.begin(new Session(this.world, id, r.seed, { drone: r.drone, difficulty: r.difficulty, upgrades: new Set(d.upgrades) }, r.checkpoint));
    else { d.resume = null; this.begin(new Session(this.world, id, 1 + Math.floor(Math.random() * 1e6), { drone: d.drone, difficulty: d.difficulty, upgrades: new Set(d.upgrades) }, null)); }
  }
  private begin(s: Session): void {
    this.endSession(); this.session = s; const st = this.stage, set = this.store.data.settings;
    st.reset(); st.rig.fixed = null; st.rig.orbit = false; st.rig.mode = set.view; st.thermal = false; st.setLighting(s.run.def.tod); s.sim.controls.chase = set.view === 'chase';
    this.hud.reset(); this.marks.reset(); this.mount(null); this.stack = []; this.mode = 'playing'; this.root.dataset.mode = this.mode; this.root.dataset.screen = '';
    this.input.enable(true); if (this.input.device === 'keys') this.input.keys.lock();
    this.music.start('game'); this.music.mode = 'game'; this.last = 0; void this.keepAwake(true); this.store.write();
  }
  private endSession(): void { this.sound.end(); this.input.enable(false); this.session = null; void this.keepAwake(false); this.count.textContent = ''; }
  private async keepAwake(on: boolean): Promise<void> { try { if (on && !this.lock) { this.lock = await navigator.wakeLock?.request('screen') ?? null; this.lock?.addEventListener('release', () => { this.lock = null; }); } else if (!on) { await this.lock?.release(); this.lock = null; } } catch { this.lock = null; } }

  pause(): void {
    if (this.mode !== 'playing' && this.mode !== 'countdown') return;
    this.mode = 'paused'; this.dirty = true; this.count.textContent = ''; this.input.enable(false); this.sound.end(); this.music.intensity(0.05); this.saveResume(); void this.keepAwake(false); this.stack = [['pause']]; this.show('pause');
  }
  private pauseScreen(): Screen {
    const s = this.session!, cp = s.resume();
    return pause(this, s.run.def.name, s.run.stage.text, { resume: () => this.unpause(), checkpoint: cp ? () => this.fromCheckpoint(cp, s.paid) : null, restart: () => this.play(s.id), settings: () => this.go('settings'), quit: () => { this.store.write(); this.toMenu('title'); } });
  }
  private unpause(): void { this.mode = 'countdown'; this.stack = []; this.countT = 3; this.mount(null); this.input.enable(true); if (this.input.device === 'keys') this.input.keys.lock(); void this.keepAwake(true); }
  private fromCheckpoint(cp: Resume, paid: number): void { this.begin(new Session(this.world, cp.id, cp.seed + 1, { drone: cp.drone, difficulty: cp.difficulty, upgrades: new Set(this.store.data.upgrades) }, cp.checkpoint, paid)); }
  private saveResume(): void { const r = this.session?.resume(); if (r) this.store.data.resume = r; this.store.write(); }

  private finish(): void {
    const s = this.session!, r = s.run.result(), cp = s.resume();
    if (!r.won) r.points = Math.max(0, r.points - Math.round(s.paid * 0.12));
    const award = record(this.store.data, r, s.sim.stats, !s.run.detectedOnce);
    if (!r.won && cp) this.store.data.resume = cp;
    this.store.write(); this.mode = 'results'; this.dirty = true; this.stack = []; this.input.enable(false); this.sound.end(); this.music.intensity(0.05); void this.keepAwake(false);
    const i = MISSION_ORDER.indexOf(s.id), n = MISSION_ORDER[i + 1];
    this.mount(results(this, r, award, { next: r.won && n && isUnlocked(this.store.data, n) ? () => { this.toMenu('title'); this.go('campaign', n); } : null, checkpoint: !r.won && cp ? () => this.fromCheckpoint(cp, Math.max(s.paid, r.score)) : null, retry: () => this.play(s.id), menu: () => this.toMenu('title') }));
    this.click(r.won ? 'checkpoint' : 'back');
  }

  // ---- frame ---------------------------------------------------------------------------------------------------
  start(): void { this.native?.check(); const f = (t: number): void => { requestAnimationFrame(f); if (this.hidden || !this.auto) { this.last = 0; return; } const dt = this.last ? Math.min(0.25, (t - this.last) / 1000) : STEP; this.last = t; this.frame(dt); }; requestAnimationFrame(f); }
  frame(dt: number): void {
    if (this.mode !== 'playing') this.menuPad();
    if (this.mode === 'menu') { this.menuFrame(dt); return; }
    const s = this.session; if (!s) return;
    if (this.mode === 'countdown') { this.countT -= dt; const n = Math.ceil(this.countT); if (this.countT <= 0) { this.mode = 'playing'; this.root.dataset.mode = 'playing'; this.count.textContent = ''; } else if (this.count.textContent !== String(n)) { this.count.textContent = String(n); this.click(); this.root.dataset.mode = 'countdown'; } }
    const live = this.mode === 'playing' || this.mode === 'ending';
    if (!live) { if (this.dirty || this.mode === 'countdown') { this.dirty = false; this.stage.render(s.sim, s.stepper.alpha, 0); if (this.mode === 'countdown') this.marks.draw(s.sim, s.run, this.stage.rig.cam, 0, false); } return; }
    this.adapt(dt);
    if (this.mode === 'playing') { this.input.sample(s.sim.controls, dt, this.stage.rig.cam.fov / 68); this.uiActions(s); }
    const slow = this.mode === 'ending' ? 0.55 : 1, alpha = s.advance(dt, slow), vdt = dt * s.sim.timeScale * slow;
    s.sim.events.drain((e) => { this.stage.effects.handle(e, s.sim); this.sound.event(e, s.sim); this.marks.event(e); this.hud.event(e, s.run); if (e.type === 'hurt') { this.stage.onHurt(e.v); this.input.vibrate(Math.min(1, e.v / 20), 40 + e.v * 4); } else if (e.type === 'checkpoint') this.saveResume(); else if (e.type === 'launch' && e.tag === 'missile') this.input.vibrate(0.4, 45); });
    this.stage.render(s.sim, alpha, vdt);
    const following = this.stage.rig.follow >= 0; if (this.mode === 'playing') this.marks.draw(s.sim, s.run, this.stage.rig.cam, dt, following); else this.marks.reset();
    this.hud.update(s.sim, s.run, dt); this.listen(); this.sound.update(s.sim, this.stage.rig.mode === 'fpv', dt, this.mode === 'playing'); this.music.intensity(this.mode === 'playing' ? this.sound.danger : 0.05);
    if (this.mode === 'playing' && s.run.outcome !== 'running') { this.mode = 'ending'; this.root.dataset.mode = 'ending'; this.endT = END_DELAY; this.input.enable(false); this.input.sample(s.sim.controls, 0); s.sim.player.invulnUntil = Infinity; this.stage.rig.orbit = s.run.outcome === 'won'; this.stage.thermal = false; }
    if (this.mode === 'ending') { this.endT -= dt; if (this.endT <= 0) this.finish(); }
  }
  private menuFrame(dt: number): void {
    this.menuAcc = Math.min(0.1, this.menuAcc + dt); while (this.menuAcc >= STEP) { this.menuAcc -= STEP; this.menu.step(STEP); }
    this.adapt(dt); this.menu.frame(this.stage, dt, this.store.data.settings.reduceMotion); this.stage.render(this.menu.sim, this.menuAcc / STEP, dt); this.listen();
  }
  private adapt(dt: number): void {
    if (this.frameTimes.length < 20000) this.frameTimes.push(dt);
    if (this.store.data.settings.quality !== 'auto' && this.qualityId === 'high') return;
    if (this.governor.frame(dt)) { const d = this.governor.dials; this.stage.setScale(d.scale); this.stage.shadowsOn = d.shadows; this.stage.setEffects(d.particles); this.stage.plantScale = d.plants; }
  }
  private uiActions(s: Session): void {
    for (const a of this.input.ui) {
      if (a === 'pause') { this.input.ui.clear(); this.pause(); return; }
      if (a === 'thermal') { this.stage.thermal = !this.stage.thermal; s.sim.controls.thermal = this.stage.thermal; this.audio.play('dry', { gain: 0.2, prio: 5 }); }
      else if (a === 'camera') { const r = this.stage.rig; r.mode = r.mode === 'chase' ? 'fpv' : 'chase'; s.sim.controls.chase = r.mode === 'chase'; }
      else if (a === 'missileCam') { if (this.stage.rig.follow >= 0) this.stage.rig.follow = -1; else this.stage.rig.followMissile(s.sim); }
    }
    this.input.ui.clear();
  }
  private listen(): void { const c = this.stage.rig.cam, e = c.matrixWorld.elements; this.audio.listener(c.position.x, c.position.y, c.position.z, -e[8]!, -e[9]!, -e[10]!, e[4]!, e[5]!, e[6]!); }
  /** Lets a gamepad drive the menus: d-pad or stick moves, A confirms, B goes back. */
  private menuPad(): void {
    let pad: Gamepad | null | undefined; try { pad = navigator.getGamepads?.().find((g) => g?.connected && g.mapping === 'standard'); } catch { return; } if (!pad) return;
    const x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0, on = new Set<number>(); pad.buttons.forEach((b, i) => { if (b.pressed) on.add(i); });
    if (y < -0.6) on.add(12); if (y > 0.6) on.add(13); if (x < -0.6) on.add(14); if (x > 0.6) on.add(15);
    const hit = (i: number): boolean => on.has(i) && !this.padHeld.has(i);
    for (const [i, d] of [[12, 'Up'], [13, 'Down'], [14, 'Left'], [15, 'Right']] as const) if (hit(i)) moveFocus(this.ui, d);
    if (hit(0)) { this.audio.unlock(); (document.activeElement as HTMLElement | null)?.click(); } if (hit(1) || (hit(9) && this.mode === 'paused')) this.back();
    this.padHeld = on;
  }
}
