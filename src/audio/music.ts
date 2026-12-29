import type { AudioEngine } from './engine';

const BPM = 92, STEP = 60 / BPM / 4;
/** Semitones above D for the scale the whole score uses. */
const SCALE = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16];
const semi = (n: number): number => 2 ** (n / 12);
const PHRASES = [[0, -1, 2, 1, 0, -1, -1, 3], [4, -1, 3, 2, 1, -1, 2, -1], [0, 1, 2, -1, 4, -1, 3, 2], [7, -1, 5, 4, -1, 3, 1, -1], [4, 5, 4, 3, 2, -1, 1, 0]];
const BASS = ['x..x..x...x.x...', 'x..x..x.x.x...x.'], DOUM = ['x.....x...x.....', 'x..x....x.....x.'], TEK = ['..x.x..x..x.x.xx', '..xx..x.x..x.xx.'], HORN = [0, 0, 5, 4, 0, 0, 8, 7];

/** Generated score in three layers that fade with danger: plucked calm, pulsing tension, drums for combat. */
export class Music {
  private readonly layer: GainNode[] = [];
  private pad: AudioBufferSourceNode | null = null;
  private step = 0; private next = 0; private timer = 0;
  private level = 0; private phrase = PHRASES[0]!;
  mode: 'off' | 'menu' | 'game' = 'off';
  constructor(private readonly e: AudioEngine) {}

  start(mode: 'menu' | 'game'): void {
    this.mode = mode;
    if (!this.e.ctx || !this.e.ready || this.timer) return;
    const c = this.e.ctx;
    if (!this.layer.length) for (let i = 0; i < 3; i++) { const g = c.createGain(); g.gain.value = 0; g.connect(this.e.music); this.layer.push(g); }
    this.pad = c.createBufferSource(); this.pad.buffer = this.e.buffer('pad')!; this.pad.loop = true; const g = c.createGain(); g.gain.value = 0.2; this.pad.connect(g); g.connect(this.layer[0]!); this.pad.start();
    this.next = c.currentTime + 0.1; this.timer = window.setInterval(() => this.schedule(), 60);
    this.intensity(this.level);
  }
  stop(): void { this.mode = 'off'; if (this.timer) clearInterval(this.timer); this.timer = 0; this.pad?.stop(); this.pad = null; }
  /** 0 calm, 0.5 tension, 1 combat. */
  intensity(v: number): void {
    this.level = v;
    if (!this.e.ctx || !this.layer.length) return;
    const t = this.e.ctx.currentTime, k = this.mode === 'menu' ? 0 : v, set = (i: number, g: number): void => { this.layer[i]!.gain.setTargetAtTime(g, t, 0.9); };
    set(0, 0.95 - k * 0.45); set(1, Math.min(1, Math.max(0, (k - 0.12) * 2.6)) * 0.85); set(2, Math.min(1, Math.max(0, (k - 0.55) * 2.6)));
  }
  private note(name: string, layer: number, at: number, gain: number, rate = 1): void {
    const c = this.e.ctx!, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.e.buffer(name)!; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); g.connect(this.layer[layer]!); s.start(at); s.onended = () => { s.disconnect(); g.disconnect(); };
  }
  private schedule(): void {
    const c = this.e.ctx!;
    if (c.state !== 'running') return;
    if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.22) { this.tick(this.step, this.next); this.step++; this.next += STEP; }
  }
  private tick(n: number, at: number): void {
    const s = n % 16, bar = Math.floor(n / 16), v = this.mode === 'menu' ? 0 : this.level, h = Math.random;
    if (s === 0 && bar % 2 === 0) this.phrase = PHRASES[Math.floor(h() * PHRASES.length)]!;
    // The melody rests every fourth pair of bars so it never becomes wallpaper.
    if (n % 2 === 0 && bar % 8 < 6) { const d = this.phrase[(n / 2) % 8]!; if (d >= 0 && h() > 0.18 + v * 0.35) { this.note('pluck', 0, at + h() * 0.012, 0.3 + h() * 0.14, semi(SCALE[d]!)); if (h() < 0.18) this.note('pluck', 0, at + STEP * 0.5, 0.15, semi(SCALE[d]!)); } }
    if (s === 0 && bar % 4 === 0) this.note('pluck', 0, at, 0.42, 0.5);
    if (v > 0.1) {
      const root = bar % 8 >= 6 ? semi(1) : bar % 8 >= 4 ? semi(-2) : 1;
      if (BASS[bar % 2]![s] === 'x') this.note('bass', 1, at, 0.42, root);
      this.note('shaker', 1, at + h() * 0.006, s % 4 === 0 ? 0.13 : 0.06 + h() * 0.03, 1);
      if (s === 0 && bar % 2 === 0) this.note('hit', 1, at, 0.4);
    }
    if (v > 0.5) {
      if (DOUM[bar % 2]![s] === 'x') this.note('doum', 2, at, 0.75);
      if (TEK[bar % 2]![s] === 'x') this.note('tek', 2, at + h() * 0.006, 0.2 + h() * 0.12, 0.95 + h() * 0.1);
      if (s === 0) this.note('hit', 2, at, 0.7);
      if (s === 0 || (s === 10 && bar % 2)) this.note('horn', 2, at, 0.16, semi(HORN[bar % 8]! - (s ? 5 : 0)) * 0.5);
      if (bar % 4 === 3 && s >= 12) this.note('doum', 2, at, 0.4 + (s - 12) * 0.1, 1.15 + (s - 12) * 0.08);
    }
  }
}
