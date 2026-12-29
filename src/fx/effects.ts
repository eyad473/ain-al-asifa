import * as THREE from 'three';
import type { SimEvent } from '../core/events';
import { isInfantry } from '../config/units';
import type { Sim } from '../entities/sim';
import type { World } from '../world/world';
import type { Debris } from './debris';
import type { Decals } from './decals';
import { type Particles, PT } from './particles';

const R = Math.random;
const S = (r: number): number => (R() * 2 - 1) * r;
interface Light { l: THREE.PointLight; t: number; life: number; power: number }
interface Later { at: number; run: () => void }

/** Turns simulation events into layered effects. Visual randomness lives here so it never disturbs the simulation. */
export class Effects {
  private readonly lights: Light[] = [];
  private readonly later: Later[] = [];
  private time = 0;
  /** Camera shake request consumed by the rig. */
  shake = 0;
  /** Full-screen flash request, 0..1. */
  flash = 0;
  cam = new THREE.Vector3();
  detail = 1;

  constructor(scene: THREE.Object3D, readonly fx: Particles, readonly decals: Decals, readonly debris: Debris, private readonly world: World, lightCount: number) {
    for (let i = 0; i < lightCount; i++) { const l = new THREE.PointLight(0xffa040, 0, 60, 1.6); scene.add(l); this.lights.push({ l, t: 1, life: 1, power: 0 }); }
  }
  private light(x: number, y: number, z: number, color: number, power: number, range: number, life: number): void {
    let best: Light | null = null;
    for (const c of this.lights) { const left = c.t >= c.life ? 0 : c.power * (1 - c.t / c.life); if (!best || left < (best.t >= best.life ? 0 : best.power * (1 - best.t / best.life))) best = c; }
    if (!best) return;
    best.l.position.set(x, y, z); best.l.color.set(color); best.l.distance = range; best.power = power; best.t = 0; best.life = life; best.l.intensity = power;
  }

  handle(e: SimEvent, sim: Sim): void {
    const fx = this.fx;
    switch (e.type) {
      case 'shot': this.muzzle(e); break;
      case 'impact': this.impact(e); break;
      case 'explosion': this.explosion(e.x, e.y, e.z, e.v, e.tag); break;
      case 'launch': {
        const big = e.tag === 'shell' ? 1.7 : 1;
        fx.spawn(PT.flash, e.x, e.y, e.z, 0, 0, 0, 0.09, 1.4 * big, 2 * big, 6, 3.6, 1.6, 1);
        for (let i = 0; i < 9 * big; i++) fx.spawn(PT.smoke, e.x - e.dx, e.y - e.dy, e.z - e.dz, e.dx * (e.tag === 'shell' ? 9 : -7) + S(3), S(2) + 0.6, e.dz * (e.tag === 'shell' ? 9 : -7) + S(3), 1.2 + R(), 0.4, 2.6 * big, 0.8, 0.74, 0.66, 0.4, 2.2, 0.3, 0.8);
        if (e.tag === 'shell') this.groundRing(e.x, e.z, 7, 0.5);
        this.light(e.x, e.y, e.z, 0xffb060, 90 * big, 40, 0.16);
        break;
      }
      case 'kill': this.kill(e); break;
      case 'smoke':
        for (let i = 0; i < 26; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * e.v * 0.75; fx.spawn(PT.smoke, e.x + Math.cos(a) * r * 0.3, e.y - 1, e.z + Math.sin(a) * r * 0.3, Math.cos(a) * r * 1.6, R() * 5, Math.sin(a) * r * 1.6, 6 + R() * 2.5, 2, 6.5 + R() * 2.5, 0.86, 0.83, 0.77, 0.85, 1.7, 0.1, 0.35); }
        break;
      case 'flare': this.light(e.x, e.y, e.z, 0xffe0a0, 120, 60, 0.6); break;
      case 'cluster': for (let i = 0; i < 6; i++) fx.spawn(PT.smoke, e.x, e.y - 0.6, e.z, S(5), -4, S(5), 0.9, 0.3, 1.4, 0.8, 0.76, 0.7, 0.4, 2, 0, 0.6); break;
      case 'boost': for (let i = 0; i < 5; i++) fx.spawn(PT.dust, e.x + S(0.5), e.y + S(0.3), e.z + S(0.5), S(2), S(1), S(2), 0.5, 0.3, 1.5, 0.75, 0.7, 0.62, 0.22, 2, 0, 0.5); break;
      case 'shield': this.shieldBurst(e); break;
      case 'lost-track': fx.spawn(PT.glow, e.x, e.y, e.z, 0, 0, 0, 0.3, 0.6, 1.6, 2, 1.5, 0.7, 0.7); break;
      case 'bump': for (let i = 0; i < 8; i++) this.spark(e.x, e.y, e.z, 8, 0, 1, 0); break;
      case 'deploy': for (let i = 0; i < 8; i++) fx.spawn(PT.dust, e.x + S(3), e.y + 0.4, e.z + S(3), S(2), 1, S(2), 1.4, 0.6, 2.4, 0.66, 0.5, 0.34, 0.35, 1.5, 0, 0.6); break;
      default: break;
    }
    void sim;
  }

  private spark(x: number, y: number, z: number, v: number, nx: number, ny: number, nz: number): void {
    this.fx.spawn(PT.streak, x, y, z, nx * v * 0.7 + S(v), ny * v * 0.7 + R() * v, nz * v * 0.7 + S(v), 0.25 + R() * 0.4, 0.025, 0.28, 5, 2.4, 0.7, 1, 1.2, -13, 0);
  }
  private muzzle(e: SimEvent): void {
    // Shrinks right in front of the lens, where a full-size flash would hide the target.
    const near = Math.min(1, Math.hypot(e.x - this.cam.x, e.y - this.cam.y, e.z - this.cam.z) / 6), big = near * (e.tag === 'boss' || e.tag === 'aa' ? 1.5 : e.tag === 'cannon' ? 0.62 : e.tag === 'wing' ? 0.35 : 1);
    this.fx.spawn(PT.flash, e.x + e.dx * 0.3, e.y + e.dy * 0.3, e.z + e.dz * 0.3, 0, 0, 0, 0.045, 0.5 * big, 0.75 * big, 6, 3.4, 1.3, 1);
    if (near > 0.5 && R() < 0.35) this.fx.spawn(PT.smoke, e.x, e.y, e.z, e.dx * 5 + S(0.6), e.dy * 5 + 0.4, e.dz * 5 + S(0.6), 0.5, 0.12, 0.7 * big, 0.7, 0.66, 0.6, 0.22, 3, 0.4, 0.6);
    if (R() < 0.4) this.light(e.x, e.y, e.z, 0xffb050, 26 * big, 18, 0.05);
  }
  private impact(e: SimEvent): void {
    const fx = this.fx, far = Math.hypot(e.x - this.cam.x, e.y - this.cam.y, e.z - this.cam.z) > 190;
    if (e.tag === 'dirt' || e.tag === 'wall') {
      const c = e.tag === 'dirt' ? [0.66, 0.49, 0.32] as const : [0.6, 0.56, 0.48] as const;
      fx.spawn(PT.dust, e.x, e.y, e.z, S(0.7), 3.2 * e.v + R() * 2, S(0.7), 0.75 + R() * 0.4, 0.16, 1.25 * e.v, c[0], c[1], c[2], 0.75, 2.4, -2, 0.7);
      if (!far) { fx.spawn(PT.dust, e.x, e.y, e.z, S(2), 1.4, S(2), 1.3, 0.3, 1.9 * e.v, c[0], c[1], c[2], 0.35, 1.8, 0, 0.8); for (let i = 0; i < 2; i++) fx.spawn(PT.streak, e.x, e.y, e.z, S(4), 5 + R() * 4, S(4), 0.5, 0.03, 0.1, 0.35, 0.25, 0.15, 0.8, 0.3, -14, 0); }
    } else if (e.tag === 'metal') {
      fx.spawn(PT.glow, e.x, e.y, e.z, 0, 0, 0, 0.07, 0.35, 0.5, 6, 3.6, 1.6, 1);
      for (let i = 0; i < (far ? 2 : 4); i++) this.spark(e.x, e.y, e.z, 7, -e.dx, 0.3, -e.dz);
    } else fx.spawn(PT.dust, e.x, e.y, e.z, S(1), 1, S(1), 0.4, 0.12, 0.6, 0.62, 0.52, 0.38, 0.5, 2, 0, 0.5);
  }
  private groundRing(x: number, z: number, r: number, a: number): void {
    const y = this.world.ground(x, z) + 0.35;
    this.fx.spawn(PT.ring, x, y, z, 0, 0, 0, 0.55, r * 0.15, r * 1.5, 0.78, 0.62, 0.44, a, 0, 0, 0);
    const n = Math.round(10 * this.detail);
    for (let i = 0; i < n; i++) { const t = (i / n) * 6.283 + R() * 0.4, v = r * 2.6; this.fx.spawn(PT.dust, x + Math.cos(t) * r * 0.25, y, z + Math.sin(t) * r * 0.25, Math.cos(t) * v, 0.6 + R(), Math.sin(t) * v, 1.3 + R() * 0.9, r * 0.12, r * 0.42, 0.68, 0.51, 0.34, 0.5, 2.6, 0, 0.6); }
  }

  /** The layered blast: flash and light, shockwave, fireball, sparks, smoke, scar. */
  explosion(x: number, y: number, z: number, size: number, tag: string): void {
    const fx = this.fx, g = this.world.ground(x, z), agl = y - g, small = tag === 'fizzle' || tag === 'intercept' || tag === 'drone' || tag === 'mini';
    const heavy = tag === 'tank' || tag === 'aa' || tag === 'fuel' || tag === 'boss' || tag === 'truck' || tag === 'apc' || tag === 'radar';
    const s = size * (tag === 'fuel' ? 0.75 : tag === 'boss' ? 0.8 : 0.82), k = this.detail, d = Math.hypot(x - this.cam.x, y - this.cam.y, z - this.cam.z);
    fx.spawn(PT.glow, x, y, z, 0, 0, 0, 0.1, s * 1.5, s * 2.3, 9, 6.5, 3.6, 1);
    fx.spawn(PT.flash, x, y, z, 0, 0, 0, 0.07, s * 1.6, s * 2.1, 9, 6, 3, 1);
    this.light(x, y + 2, z, 0xffa850, 160 * s, 14 * s + 25, heavy ? 0.7 : 0.4);
    this.shake = Math.max(this.shake, Math.min(1.2, (s * 7) / Math.max(12, d)));
    if (d < 45) this.flash = Math.max(this.flash, Math.min(0.35, (s * 1.6) / Math.max(18, d)));
    if (agl < s * 1.3 && !small) this.groundRing(x, z, s, 0.6);
    // Fireball: overlapping noisy cores that cool as they rise.
    const balls = Math.round((small ? 5 : heavy ? 15 : 10) * k);
    for (let i = 0; i < balls; i++) {
      const a = R() * 6.283, u = R(), v = s * (0.7 + R() * 1.6), life = 0.4 + R() * 0.5 + (heavy ? 0.35 : 0);
      fx.spawn(PT.fire, x + S(s * 0.16), y + R() * s * 0.16, z + S(s * 0.16), Math.cos(a) * v * (1 - u * 0.4), u * v * 1.5 + s * 0.2, Math.sin(a) * v * (1 - u * 0.4), life, s * 0.2, s * (0.42 + R() * 0.3), 1, 1, 1, 1, 3, s * 0.5, 0.2);
    }
    const sparks = Math.round((small ? 8 : 22) * k);
    for (let i = 0; i < sparks; i++) { const a = R() * 6.283, v = 10 + R() * 9 * Math.sqrt(s); fx.spawn(PT.streak, x, y, z, Math.cos(a) * v, 4 + R() * v * 0.9, Math.sin(a) * v, 0.5 + R() * 1, 0.045, 0.5, 6, 2.6, 0.6, 1, 0.7, -14, 0); }
    if (agl < s * 0.9) {
      // Earth thrown up in dark spikes.
      const n = Math.round((small ? 3 : 9) * k);
      for (let i = 0; i < n; i++) { const a = R() * 6.283, sp = R() * 0.45, v = s * (1.6 + R() * 1.4); fx.spawn(PT.dust, x, g + 0.3, z, Math.cos(a) * v * sp, v, Math.sin(a) * v * sp, 1.2 + R() * 0.9, s * 0.1, s * 0.34, 0.42, 0.3, 0.19, 0.85, 1.4, -8, 0.4); }
      if (!small || tag === 'drone') this.decals.add(x, z, s * (heavy ? 0.95 : 0.75) + 0.8);
    }
    const smoke = Math.round((small ? 4 : heavy ? 14 : 7) * k), dark = heavy ? 0.1 : 0.2;
    this.after(0.12, () => { for (let i = 0; i < smoke; i++) { const a = R() * 6.283, v = s * (0.3 + R() * 0.7); fx.spawn(PT.smoke, x + S(s * 0.25), y + R() * s * 0.3, z + S(s * 0.25), Math.cos(a) * v, s * (0.35 + R() * 0.6), Math.sin(a) * v, (small ? 1.4 : 3) + R() * (heavy ? 3.4 : 1.6), s * 0.24, s * (0.62 + R() * 0.45), dark + 0.05, dark + 0.025, dark, 0.8, 1.2, 0.5, 0.8); } });
    if (tag === 'player') this.debris.burst(x, y, z, 12, 9, 0.5, 0);
    if (tag === 'missile') this.debris.burst(x, y, z, 2, 9, 0.6, 0);
    if (tag === 'drone') this.debris.burst(x, y, z, 5, 6, 0.6, 0);
    if (heavy) {
      this.debris.burst(x, y, z, Math.round((tag === 'boss' ? 34 : tag === 'fuel' ? 12 : 13) * Math.max(0.6, k)), 9 + s * 0.55, Math.min(4, s * 0.22), tag === 'fuel' || tag === 'radar' ? 0 : 4);
      // Ammunition cooks off a few moments later.
      for (let i = 0; i < 3; i++) this.after(0.35 + R() * 1.7, () => { this.jet(x + S(1.2), y + 0.8, z + S(1.2)); });
    }
  }
  private jet(x: number, y: number, z: number): void {
    const dx = S(0.4), dz = S(0.4);
    for (let i = 0; i < 9; i++) this.fx.spawn(PT.fire, x, y + i * 0.16, z, dx * i * 1.6, 5 + i * 1.7, dz * i * 1.6, 0.3 + R() * 0.3, 0.4, 0.9, 1.2, 1, 0.9, 1, 1.5, 0, 0.2);
    for (let i = 0; i < 9; i++) this.spark(x, y, z, 11, 0, 1, 0);
    this.light(x, y + 1, z, 0xffa040, 120, 30, 0.25);
  }
  private kill(e: SimEvent): void {
    if (isInfantry(e.tag as 'rifle')) for (let i = 0; i < 4; i++) this.fx.spawn(PT.dust, e.x + S(0.4), e.y - 0.6, e.z + S(0.4), S(1.2), 0.7, S(1.2), 0.9, 0.25, 1.1, 0.66, 0.5, 0.34, 0.4, 2, 0, 0.6);
    if (e.tag === 'target') { this.debris.burst(e.x, e.y, e.z, 7, 7, 0.8, 0); this.explosion(e.x, e.y, e.z, 3.4, 'intercept'); }
    if (e.tag === 'pod') this.explosion(e.x, e.y, e.z, 7, 'aa');
    if (e.tag === 'boss') for (let i = 0; i < 9; i++) this.after(0.25 + i * 0.32, () => this.explosion(e.x + S(6), e.y + S(2), e.z + S(8), 8 + R() * 5, 'apc'));
  }
  private shieldBurst(e: SimEvent): void {
    for (let i = 0; i < 26; i++) { const a = R() * 6.283, u = S(1), c = Math.sqrt(1 - u * u); this.fx.spawn(PT.streak, e.x, e.y, e.z, Math.cos(a) * c * 15, u * 15, Math.sin(a) * c * 15, 0.35, 0.05, 0.5, 5, 3.4, 1.6, 1, 3, 0, 0); }
    this.light(e.x, e.y, e.z, 0xffd9a0, 160, 40, 0.3); this.shake = Math.max(this.shake, 0.5);
  }
  private after(delay: number, run: () => void): void { this.later.push({ at: this.time + delay, run }); }

  update(dt: number): void {
    this.time += dt;
    for (let i = this.later.length - 1; i >= 0; i--) {
      if (this.later[i]!.at > this.time) continue;
      const f = this.later[i]!; this.later[i] = this.later[this.later.length - 1]!; this.later.pop(); f.run();
    }
    for (const c of this.lights) { c.t += dt; c.l.intensity = c.t >= c.life ? 0 : c.power * (1 - c.t / c.life) ** 1.6; }
  }
  clear(): void { this.later.length = 0; this.shake = this.flash = 0; for (const c of this.lights) { c.t = c.life; c.l.intensity = 0; } this.fx.clear(); this.decals.clear(); this.debris.clear(); }
}
