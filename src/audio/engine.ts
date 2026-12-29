import { BANK, RATE } from './bank';

const MAX_VOICES = 30;
interface Voice { src: AudioBufferSourceNode; gain: GainNode; until: number; prio: number }
export interface PlayOptions { gain?: number; rate?: number; delay?: number; prio?: number; pan?: { x: number; y: number; z: number }; ref?: number; cut?: number }

/** Owns the audio graph: spatial voices and loops into an effects bus, the score into its own bus that ducks. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  sfx!: GainNode; music!: GainNode;
  private duck!: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private voices: Voice[] = [];
  private sfxVol = 0.8; private musicVol = 0.55;
  private lx = 0; private ly = 0; private lz = 0;
  hrtf = false;
  onReady: (() => void) | null = null;

  /** Must be called from a user gesture; safe to call again. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume(); return; }
    const Ctor = globalThis.AudioContext;
    if (!Ctor) return;
    try { this.ctx = new Ctor({ latencyHint: 'interactive' }); } catch { return; }
    const c = this.ctx, limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.knee.value = 8; limiter.ratio.value = 7; limiter.attack.value = 0.003; limiter.release.value = 0.18; limiter.connect(c.destination);
    this.sfx = c.createGain(); this.music = c.createGain(); this.duck = c.createGain();
    this.sfx.gain.value = this.sfxVol; this.music.gain.value = this.musicVol; this.sfx.connect(limiter); this.music.connect(this.duck); this.duck.connect(limiter);
    void this.fill();
  }
  /** Synthesises the bank in slices so the menu never stalls. */
  private async fill(): Promise<void> {
    let t = performance.now();
    for (const [name, make] of Object.entries(BANK)) {
      const data = make(), b = this.ctx!.createBuffer(1, data.length, RATE); b.copyToChannel(data as Float32Array<ArrayBuffer>, 0); this.buffers.set(name, b);
      if (performance.now() - t > 9) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
    }
    this.onReady?.();
  }
  get ready(): boolean { return this.buffers.size === Object.keys(BANK).length; }
  buffer(name: string): AudioBuffer | undefined { return this.buffers.get(name); }
  setVolumes(sfx: number, music: number): void {
    this.sfxVol = sfx; this.musicVol = music;
    if (this.ctx) { this.sfx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.03); this.music.gain.setTargetAtTime(music, this.ctx.currentTime, 0.05); }
  }
  suspend(): void { if (this.ctx?.state === 'running') void this.ctx.suspend(); }
  resume(): void { if (this.ctx?.state === 'suspended') void this.ctx.resume(); }
  listener(x: number, y: number, z: number, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void {
    this.lx = x; this.ly = y; this.lz = z;
    if (!this.ctx) return;
    const l = this.ctx.listener, t = this.ctx.currentTime;
    if (l.positionX) {
      const set = (p: AudioParam, v: number): void => { p.setTargetAtTime(v, t, 0.02); };
      set(l.positionX, x); set(l.positionY, y); set(l.positionZ, z); set(l.forwardX, fx); set(l.forwardY, fy); set(l.forwardZ, fz); set(l.upX, ux); set(l.upY, uy); set(l.upZ, uz);
    } else { l.setPosition(x, y, z); l.setOrientation(fx, fy, fz, ux, uy, uz); }
  }
  distance(p: { x: number; y: number; z: number }): number { return Math.hypot(p.x - this.lx, p.y - this.ly, p.z - this.lz); }
  panner(ref: number): PannerNode {
    const p = this.ctx!.createPanner(); p.panningModel = this.hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.maxDistance = 1200;
    return p;
  }
  /** Plays a one-shot. Low-priority sounds give way when every voice is busy. */
  play(name: string, o: PlayOptions = {}): void {
    const c = this.ctx, b = this.buffers.get(name);
    if (!c || !b || c.state !== 'running') return;
    const now = c.currentTime, prio = o.prio ?? 1, rate = o.rate ?? 1, at = now + (o.delay ?? 0);
    this.voices = this.voices.filter((v) => v.until > now);
    if (this.voices.length >= MAX_VOICES) {
      let k = -1; this.voices.forEach((v, i) => { if (v.prio < prio && (k < 0 || v.prio < this.voices[k]!.prio)) k = i; });
      if (k < 0) return;
      const v = this.voices.splice(k, 1)[0]!; v.gain.gain.setTargetAtTime(0, now, 0.01); v.src.stop(now + 0.05);
    }
    const src = c.createBufferSource(), gain = c.createGain(); src.buffer = b; src.playbackRate.value = rate; gain.gain.value = o.gain ?? 1;
    let node: AudioNode = src;
    if (o.cut && o.cut < 12000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.cut; node.connect(f); node = f; }
    node.connect(gain);
    if (o.pan) { const p = this.panner(o.ref ?? 12); p.positionX.value = o.pan.x; p.positionY.value = o.pan.y; p.positionZ.value = o.pan.z; gain.connect(p); p.connect(this.sfx); } else gain.connect(this.sfx);
    src.start(at); src.onended = () => { src.disconnect(); gain.disconnect(); };
    this.voices.push({ src, gain, until: at + b.duration / rate, prio });
  }
  /** Lowers the score for a moment under a large blast. */
  duckMusic(depth: number, time: number): void {
    if (!this.ctx) return;
    const g = this.duck.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1 - depth, t, 0.03); g.setTargetAtTime(1, t + time * 0.35, time * 0.45);
  }
  get voiceCount(): number { return this.voices.length; }
}

/** A looping sound whose position, level and pitch follow something in the world. */
export class Loop {
  private readonly src: AudioBufferSourceNode; private readonly gain: GainNode; private readonly pan: PannerNode | null;
  constructor(private readonly e: AudioEngine, name: string, spatial: number | null) {
    const c = e.ctx!; this.src = c.createBufferSource(); this.gain = c.createGain(); this.gain.gain.value = 0; this.src.buffer = e.buffer(name)!; this.src.loop = true; this.src.connect(this.gain);
    this.pan = spatial === null ? null : e.panner(spatial);
    if (this.pan) { this.gain.connect(this.pan); this.pan.connect(e.sfx); } else this.gain.connect(e.sfx);
    this.src.start(0, Math.random() * this.src.buffer.duration);
  }
  set(gain: number, rate = 1, x = 0, y = 0, z = 0, smooth = 0.08): void {
    const t = this.e.ctx!.currentTime; this.gain.gain.setTargetAtTime(gain, t, smooth); this.src.playbackRate.setTargetAtTime(rate, t, smooth);
    if (this.pan) { this.pan.positionX.setTargetAtTime(x, t, 0.03); this.pan.positionY.setTargetAtTime(y, t, 0.03); this.pan.positionZ.setTargetAtTime(z, t, 0.03); }
  }
  stop(): void { const t = this.e.ctx!.currentTime; this.gain.gain.setTargetAtTime(0, t, 0.06); this.src.stop(t + 0.4); this.src.onended = () => { this.src.disconnect(); this.gain.disconnect(); this.pan?.disconnect(); }; }
}
