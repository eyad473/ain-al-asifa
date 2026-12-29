import { Rng } from '../core/rng';

/** Every sound is computed here as raw samples, so the game ships no audio files. */
export const RATE = 32000;
type Fn = (t: number, i: number) => number;
const TAU = Math.PI * 2;
const make = (sec: number, f: Fn): Float32Array => { const n = Math.floor(sec * RATE), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i / RATE, i); return o; };
const exp = (t: number, k: number): number => Math.exp(-t * k);
const att = (t: number, a: number): number => Math.min(1, t / a);
/** One-pole low-pass with a cutoff that may move over time. */
const lp = (src: Float32Array, cut: (t: number) => number): Float32Array => { let y = 0; for (let i = 0; i < src.length; i++) { y += (src[i]! - y) * (1 - Math.exp((-TAU * cut(i / RATE)) / RATE)); src[i] = y; } return src; };
const hp = (src: Float32Array, cut: number): Float32Array => { const a = 1 - Math.exp((-TAU * cut) / RATE); let y = 0; for (let i = 0; i < src.length; i++) { y += (src[i]! - y) * a; src[i] = src[i]! - y; } return src; };
const mix = (...l: Float32Array[]): Float32Array => { const o = new Float32Array(Math.max(...l.map((b) => b.length))); for (const b of l) for (let i = 0; i < b.length; i++) o[i]! += b[i]!; return o; };
const norm = (b: Float32Array, peak = 0.95, drive = 1, tail = 200): Float32Array => { let m = 0; for (let i = 0; i < b.length; i++) { if (drive > 1) b[i] = Math.tanh(b[i]! * drive); m = Math.max(m, Math.abs(b[i]!)); } if (m > 0) for (let i = 0; i < b.length; i++) b[i]! *= peak / m; const f = Math.min(tail, b.length); for (let i = 0; i < f; i++) b[b.length - 1 - i]! *= i / f; return b; };
/** Crossfades the end into the start so the buffer loops without a click. */
const loop = (b: Float32Array, fade = 0.15): Float32Array => { const f = Math.floor(fade * RATE), n = b.length - f, o = b.slice(0, n); for (let i = 0; i < f; i++) { const k = i / f; o[i] = b[i]! * Math.sqrt(k) + b[n + i]! * Math.sqrt(1 - k); } return norm(o, 0.8, 1, 0); };
/** Sine whose phase follows a moving frequency. */
const sweep = (sec: number, f: (t: number) => number, a: (t: number) => number): Float32Array => { let p = 0; return make(sec, (t) => { p += (TAU * f(t)) / RATE; return Math.sin(p) * a(t); }); };

const gun = (r: Rng): Float32Array => {
  const k = r.range(0.92, 1.08), n = (): number => r.spread(1);
  return norm(mix(
    make(0.012, (t) => n() * exp(t, 260) * 1.4),
    sweep(0.16, (t) => (70 + 240 * exp(t, 55)) * k, (t) => exp(t, 24) * 1.25),
    lp(make(0.2, (t) => n() * exp(t, 30) * 1.5), (t) => 900 + 5200 * exp(t, 40)),
    hp(make(0.07, (t) => n() * exp(t, 75) * 0.5), 2600),
    make(0.1, (t) => (t > 0.035 ? Math.sin(TAU * 1850 * k * t) * exp(t - 0.035, 120) * 0.12 : 0)),
  ), 0.95, 1.6);
};
const blast = (r: Rng, size: number): Float32Array => {
  const n = (): number => r.spread(1), sec = 1.6 + size * 1.7;
  let crack = 0;
  return norm(mix(
    make(0.03, (t) => n() * exp(t, 120) * 1.8),
    sweep(sec * 0.6, (t) => 26 + (95 - size * 30) * exp(t, 7), (t) => att(t, 0.004) * exp(t, 4.6 - size * 2) * 1.6),
    lp(make(sec, (t) => n() * att(t, 0.003) * (exp(t, 7) * 2.4 + exp(t, 2.2 - size * 0.8) * 0.9)), (t) => 130 + (3400 - size * 1200) * exp(t, 5.5)),
    lp(make(sec, (t) => { if (r.next() < 0.0011 * exp(t, 1.6)) crack = r.range(0.3, 1); crack *= 0.992; return t > 0.18 ? n() * crack * 0.55 * exp(t, 1.4) : 0; }), () => 2600),
  ), 0.98, 2.1);
};
const noiseLoop = (r: Rng, sec: number, lo: number, hi: number, wob = 0): Float32Array => loop(hp(lp(make(sec, () => r.spread(1)), (t) => hi * (1 + wob * Math.sin((TAU * t) / (sec - 0.15)))), lo));
/** Karplus-Strong string, used by the score for its dry plucked voice. */
const pluck = (r: Rng, freq: number): Float32Array => { const p = Math.round(RATE / freq), ring = new Float32Array(p); for (let i = 0; i < p; i++) ring[i] = r.spread(1) * (i % 7 < 4 ? 1 : 0.4); let k = 0; return norm(lp(make(1.8, (t) => { const v = ring[k]!, nx = ring[(k + 1) % p]!; ring[k] = (v * 0.52 + nx * 0.48) * 0.9965; k = (k + 1) % p; return v * exp(t, 1.7); }), () => 3800)); };
const drum = (r: Rng, f0: number, ring: number, snap: number): Float32Array => norm(mix(sweep(0.9, (t) => f0 * (1 + 0.9 * exp(t, 38)), (t) => exp(t, ring)), lp(make(0.12, (t) => r.spread(1) * exp(t, 45) * snap), () => 2400)), 0.95, 1.3);
const chirp = (list: readonly (readonly [number, number, number])[], shape = 0.2): Float32Array => { const end = Math.max(...list.map(([a, d]) => a + d)); return norm(make(end + 0.02, (t) => { let v = 0; for (const [a, d, f] of list) if (t >= a && t < a + d) { const u = t - a, s = Math.sin(TAU * f * u); v += (s + shape * Math.sin(TAU * f * 3 * u)) * att(u, 0.004) * Math.min(1, (d - u) / 0.012); } return v; }), 0.8); };

export const BANK: Record<string, () => Float32Array> = {
  gun0: () => gun(new Rng(1)), gun1: () => gun(new Rng(2)), gun2: () => gun(new Rng(3)), gun3: () => gun(new Rng(4)),
  boom0: () => blast(new Rng(11), 0.35), boom1: () => blast(new Rng(12), 0.7), boom2: () => blast(new Rng(13), 1), boom3: () => blast(new Rng(14), 0.85),
  rifle: () => { const r = new Rng(21); return norm(mix(make(0.006, (t) => r.spread(1) * exp(t, 400)), lp(make(0.11, (t) => r.spread(1) * exp(t, 48)), (t) => 700 + 4500 * exp(t, 60))), 0.9, 1.4); },
  cannonBig: () => { const r = new Rng(22); return norm(mix(sweep(0.8, (t) => 38 + 130 * exp(t, 20), (t) => exp(t, 6.5) * 1.6), lp(make(0.9, (t) => r.spread(1) * exp(t, 7) * 1.8), (t) => 220 + 3600 * exp(t, 14))), 0.98, 2); },
  launch: () => { const r = new Rng(23); return norm(mix(lp(make(1.3, (t) => r.spread(1) * att(t, 0.03) * exp(t, 2.6)), (t) => 500 + 3800 * exp(t, 2.8)), sweep(0.4, (t) => 90 - 60 * t, (t) => exp(t, 9)), make(0.02, (t) => r.spread(1) * exp(t, 150))), 0.95, 1.4); },
  flare: () => { const r = new Rng(24); return norm(mix(sweep(0.12, (t) => 420 - 2200 * t, (t) => exp(t, 32)), hp(lp(make(0.9, (t) => r.spread(1) * exp(t, 4) * (0.6 + 0.4 * Math.sin(t * 160))), () => 6200), 1400)), 0.8); },
  metal: () => { const r = new Rng(25); return norm(mix(...[1430, 2210, 3170, 4630].map((f, i) => make(0.16, (t) => Math.sin(TAU * f * t) * exp(t, 34 + i * 14) * 0.5)), make(0.02, (t) => r.spread(1) * exp(t, 170)))); },
  weak: () => { const r = new Rng(26); return norm(mix(...[620, 987, 1433].map((f, i) => make(0.22, (t) => Math.sin(TAU * f * t) * exp(t, 20 + i * 9) * 0.5)), make(0.012, (t) => r.spread(1) * exp(t, 250)))); },
  dirt: () => { const r = new Rng(27); return norm(lp(make(0.16, (t) => r.spread(1) * exp(t, 30)), (t) => 260 + 1500 * exp(t, 30))); },
  hurt: () => { const r = new Rng(28); return norm(mix(sweep(0.25, (t) => 60 + 140 * exp(t, 30), (t) => exp(t, 13)), hp(make(0.12, (t) => r.spread(1) * exp(t, 34) * 0.7), 900), make(0.2, (t) => Math.sin(TAU * 840 * t) * exp(t, 30) * 0.3)), 0.95, 1.5); },
  whiz: () => { const r = new Rng(29); return norm(mix(sweep(0.26, (t) => 3400 - 8600 * t, (t) => Math.sin((Math.PI * t) / 0.26) ** 2 * 0.35), hp(lp(make(0.26, (t) => r.spread(1) * Math.sin((Math.PI * t) / 0.26) ** 3), (t) => 5200 - 11000 * t), 700))); },
  boost: () => { const r = new Rng(30); return norm(lp(make(0.7, (t) => r.spread(1) * att(t, 0.05) * exp(t, 5)), (t) => 500 + 4200 * exp(t, 5))); },
  shield: () => norm(mix(sweep(0.7, (t) => 300 + 900 * exp(t, 6), (t) => exp(t, 6)), make(0.7, (t) => Math.sin(TAU * 1210 * t) * exp(t, 7) * 0.4))),
  smoke: () => { const r = new Rng(31); return norm(lp(make(1.6, (t) => r.spread(1) * att(t, 0.06) * exp(t, 2.4)), () => 1500)); },
  dry: () => chirp([[0, 0.035, 240], [0.05, 0.035, 190]], 0.5), reload: () => chirp([[0, 0.05, 620], [0.06, 0.07, 930]], 0.1), click: () => chirp([[0, 0.028, 980]], 0.15), back: () => chirp([[0, 0.03, 620]], 0.15),
  locked: () => chirp([[0, 0.06, 1480], [0.08, 0.06, 1480], [0.16, 0.11, 1960]], 0.12), tick: () => chirp([[0, 0.022, 1320]], 0.1),
  incoming: () => chirp([[0, 0.075, 880], [0.09, 0.075, 1175]], 0.45), overheat: () => chirp([[0, 0.14, 330], [0.16, 0.2, 262]], 0.6), critical: () => chirp([[0, 0.16, 523], [0.2, 0.16, 415]], 0.35),
  checkpoint: () => chirp([[0, 0.1, 587], [0.1, 0.1, 784], [0.2, 0.22, 1175]], 0.08), radio: () => { const r = new Rng(32); return norm(hp(lp(make(0.13, (t) => r.spread(1) * att(t, 0.01) * exp(t, 14)), () => 3200), 900), 0.6); },
  hitmark: () => chirp([[0, 0.02, 2400]], 0.05), killmark: () => chirp([[0, 0.03, 1760], [0.035, 0.07, 2640]], 0.08), pulse: () => sweep(0.8, (t) => 700 + 500 * t, (t) => att(t, 0.02) * exp(t, 5) * 0.8),
  slow: () => norm(sweep(0.9, (t) => 260 * exp(t, 1.7), (t) => att(t, 0.05) * exp(t, 2.6))),
  rotor: () => { const r = new Rng(41), f = [93, 94.7, 96.1, 91.9], ph = f.map(() => r.next()), hiss = noiseLoop(r, 1.15, 900, 4200); const o = make(1.15, (t, i) => { let v = 0; f.forEach((q, k) => { for (let h = 1; h < 9; h++) v += Math.sin(TAU * (q * h * t + ph[k]! * h)) / h ** 1.25; }); return v * 0.24 + (hiss[i % hiss.length] ?? 0) * 0.32 * (0.7 + 0.3 * Math.sin(TAU * 93 * t)); }); return loop(o); },
  tracked: () => { const r = new Rng(42), n = lp(make(1.65, () => r.spread(1)), () => 420), sq = hp(lp(make(1.65, () => r.spread(1)), () => 3000), 1500); return loop(make(1.65, (t, i) => { let v = 0; for (let h = 1; h < 7; h++) v += Math.sin(TAU * 34 * h * t + h) / h; return v * 0.5 + n[i]! * 2 + sq[i]! * 0.5 * Math.max(0, Math.sin(TAU * 11 * t)) ** 4; })); },
  wheeled: () => { const r = new Rng(43), n = lp(make(1.3, () => r.spread(1)), () => 900); return loop(make(1.3, (t, i) => { let v = 0; for (let h = 1; h < 8; h++) v += Math.sin(TAU * 52 * h * t + h * h) / h ** 1.1; return v * 0.5 + n[i]! * 0.9; })); },
  hostileRotor: () => loop(make(1.0, (t) => { let v = 0; for (const q of [141, 143.4, 146]) for (let h = 1; h < 6; h++) v += Math.sin(TAU * q * h * t) / h; return v * 0.3; })),
  motor: () => { const r = new Rng(44), n = lp(make(1.2, () => r.spread(1)), () => 2600); return loop(make(1.2, (t, i) => n[i]! * 1.4 + Math.sin(TAU * 310 * t) * 0.25 + Math.sin(TAU * 466 * t) * 0.15)); },
  wind: () => noiseLoop(new Rng(45), 5, 60, 520, 0.45), gale: () => noiseLoop(new Rng(46), 4, 220, 1700, 0.5), fire: () => { const r = new Rng(47); let c = 0; const b = lp(make(2.2, () => r.spread(1)), () => 300); return loop(make(2.2, (_t, i) => { if (r.next() < 0.0009) c = r.range(0.3, 1); c *= 0.985; return b[i]! * 1.6 + r.spread(1) * c * 0.5; })); },
  pluck: () => pluck(new Rng(51), 146.83), doum: () => drum(new Rng(52), 62, 7, 0.25), tek: () => drum(new Rng(53), 235, 24, 0.9), hit: () => drum(new Rng(54), 41, 3.6, 0.5),
  shaker: () => { const r = new Rng(55); return norm(hp(make(0.09, (t) => r.spread(1) * att(t, 0.02) * exp(t, 45)), 3500), 0.7); },
  pad: () => loop(make(4.15, (t) => { let v = 0; for (const [f, a] of [[73.42, 1], [73.9, 0.9], [110, 0.6], [110.4, 0.5], [146.83, 0.35], [147.6, 0.3]] as const) v += a * (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2 * t + 1) + 0.18 * Math.sin(TAU * f * 3 * t + 2)); return v * (0.8 + 0.2 * Math.sin((TAU * t) / 4)); }), 0.15),
  bass: () => norm(lp(make(0.5, (t) => { let v = 0; for (let h = 1; h < 9; h++) v += Math.sin(TAU * 73.42 * h * t) / h; return v * att(t, 0.006) * exp(t, 7); }), (t) => 180 + 900 * exp(t, 12))),
  horn: () => norm(lp(make(1.1, (t) => { let v = 0; for (const d of [1, 1.004, 0.5]) for (let h = 1; h < 8; h++) v += Math.sin(TAU * 146.83 * d * h * t) / h; return v * att(t, 0.05) * Math.min(1, (1.1 - t) / 0.3); }), (t) => 350 + 1300 * Math.min(1, t * 5) * exp(t, 1.4))),
};
export type SoundName = string;
