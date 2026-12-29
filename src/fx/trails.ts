import type { Sim } from '../entities/sim';
import { MAX_FLARES, MAX_PROJECTILES } from '../entities/projectile';
import { lerp } from '../core/math';
import { type Particles, PT } from './particles';

const S = (r: number): number => (Math.random() * 2 - 1) * r;

/** Tracers are redrawn every frame from the simulation; missiles leave smoke at fixed spacing regardless of frame rate. */
export class ProjectileFx {
  private readonly lx = new Float32Array(MAX_PROJECTILES); private readonly ly = new Float32Array(MAX_PROJECTILES); private readonly lz = new Float32Array(MAX_PROJECTILES);
  private readonly serial = new Int32Array(MAX_PROJECTILES).fill(-1);
  private readonly flareAcc = new Float32Array(MAX_FLARES);
  constructor(private readonly fx: Particles) {}

  update(sim: Sim, alpha: number, dt: number): void {
    const fx = this.fx, one = Math.max(dt * 0.99, 0.004);
    sim.projectiles.forEach((p, i) => {
      if (!p.active) return;
      const x = lerp(p.px, p.x, alpha), y = lerp(p.py, p.y, alpha), z = lerp(p.pz, p.z, alpha);
      if (this.serial[i] !== p.serial) { this.serial[i] = p.serial; this.lx[i] = x; this.ly[i] = y; this.lz[i] = z; }
      const v = Math.hypot(p.vx, p.vy, p.vz) || 1, dx = p.vx / v, dy = p.vy / v, dz = p.vz / v;
      switch (p.kind) {
        case 'round': fx.spawn(PT.streak, x, y, z, dx, dy, dz, one, 0.05, 3.6, 6, 3.4, 1.1, 1, 0, 0, 0); break;
        case 'bullet': fx.spawn(PT.streak, x, y, z, dx, dy, dz, one, 0.045, 2.6, 6, 1.5, 0.45, 1, 0, 0, 0); break;
        case 'flak': fx.spawn(PT.streak, x, y, z, dx, dy, dz, one, 0.075, 3.6, 7, 1.7, 0.5, 1, 0, 0, 0); break;
        case 'shell': fx.spawn(PT.streak, x, y, z, dx, dy, dz, one, 0.16, 2.2, 7, 2.6, 0.7, 1, 0, 0, 0); fx.spawn(PT.glow, x, y, z, 0, 0, 0, one, 0.75, 0.75, 4, 1.6, 0.5, 0.8); this.trail(i, x, y, z, 2.6, 0.2, 0.9, 0.55, 0.22); break;
        case 'bomblet': fx.spawn(PT.streak, x, y, z, dx, dy, dz, one, 0.09, 0.5, 0.25, 0.22, 0.18, 1, 0, 0, 0); break;
        default: {
          const mini = p.kind === 'mini' ? 0.6 : 1, hostile = !p.friendly;
          fx.spawn(PT.glow, x - dx * 0.8, y - dy * 0.8, z - dz * 0.8, 0, 0, 0, one, 0.85 * mini, 0.85 * mini, hostile ? 7 : 6, hostile ? 2.4 : 3.6, hostile ? 0.6 : 1.4, 1);
          fx.spawn(PT.streak, x + dx * 0.2, y + dy * 0.2, z + dz * 0.2, dx, dy, dz, one, 0.09 * mini, 0.7, 0.3, 0.27, 0.22, 1, 0, 0, 0);
          this.trail(i, x, y, z, 1.35, 0.22 * mini, 1.15 * mini, 0.72, 0.5);
        }
      }
    });
    sim.flares.forEach((f, i) => {
      if (!f.active) return;
      const x = lerp(f.px, f.x, alpha), y = lerp(f.py, f.y, alpha), z = lerp(f.pz, f.z, alpha), fl = 0.8 + Math.random() * 0.4;
      fx.spawn(PT.glow, x, y, z, 0, 0, 0, one, 1.5 * fl, 1.5 * fl, 9, 6.6, 3.4, 1);
      this.flareAcc[i]! += dt;
      if (this.flareAcc[i]! > 0.035) { this.flareAcc[i] = 0; fx.spawn(PT.smoke, x, y, z, S(0.4), S(0.4), S(0.4), 1.8, 0.25, 1.5, 0.92, 0.88, 0.8, 0.5, 1, 0.2, 0.6); }
    });
  }
  private trail(i: number, x: number, y: number, z: number, gap: number, s0: number, s1: number, shade: number, a: number): void {
    const dx = x - this.lx[i]!, dy = y - this.ly[i]!, dz = z - this.lz[i]!, d = Math.hypot(dx, dy, dz), n = Math.min(8, Math.floor(d / gap));
    for (let k = 1; k <= n; k++) { const t = (k * gap) / d; this.fx.spawn(PT.smoke, this.lx[i]! + dx * t, this.ly[i]! + dy * t, this.lz[i]! + dz * t, S(0.25), S(0.25), S(0.25), 1.5 + Math.random() * 0.9, s0, s1, shade, shade * 0.96, shade * 0.9, a, 1, 0.1, 0.35); }
    if (n > 0) { const t = (n * gap) / d; this.lx[i]! += dx * t; this.ly[i]! += dy * t; this.lz[i]! += dz * t; }
  }
}
