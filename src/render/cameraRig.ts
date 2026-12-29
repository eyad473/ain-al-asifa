import * as THREE from 'three';
import { CHASE } from '../entities/player';
import { clamp, damp, lerp } from '../core/math';
import type { Sim } from '../entities/sim';
import type { World } from '../world/world';

export type CamMode = 'chase' | 'fpv';
/** Chase spring, cockpit view, missile follow and a slow orbit for menus and defeat. */
export class CameraRig {
  readonly cam = new THREE.PerspectiveCamera(68, 1, 0.25, 4200);
  mode: CamMode = 'chase';
  /** Projectile index being followed, or -1. */
  follow = -1; private followSerial = 0; private hold = 0;
  orbit = false;
  /** Fixed pose used by the menu and by review shots: x, y, z, yaw, pitch. */
  fixed: [number, number, number, number, number] | null = null;
  shakeScale = 1;
  private readonly pos = new THREE.Vector3(); private readonly look = new THREE.Vector3(); private readonly off = new THREE.Vector3();
  private trauma = 0; private roll = 0; private fov = 68; private t = 0; private portrait = 1;
  constructor(private readonly world: World) {}

  resize(aspect: number): void { this.cam.aspect = aspect; this.portrait = aspect < 1 ? 1.12 : 1; this.cam.updateProjectionMatrix(); }
  shake(v: number): void { this.trauma = Math.min(1, this.trauma + v); }
  snap(): void { this.off.set(0, 0, 0); this.follow = -1; this.hold = 0; this.trauma = 0; }
  followMissile(sim: Sim): void {
    let best = -1, age = Infinity;
    sim.projectiles.forEach((p, i) => { if (p.active && p.kind === 'missile' && p.age < age) { age = p.age; best = i; } });
    if (best >= 0) { this.follow = best; this.followSerial = sim.projectiles[best]!.serial; this.hold = 1.1; }
  }

  update(sim: Sim, alpha: number, dt: number): void {
    const p = sim.player, c = this.cam;
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const x = lerp(p.px, p.x, alpha), y = lerp(p.py, p.y, alpha), z = lerp(p.pz, p.z, alpha);
    // Pending look input is applied right away so aiming never waits for the next step.
    const yaw = p.yaw + sim.controls.dyaw, pitch = clamp(p.pitch + sim.controls.dpitch, -1.35, 0.9), cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    let wantFov = 68 + (p.boost > 0 ? 13 : 0) + clamp(p.speed - 20, 0, 20) * 0.22;
    if (this.fixed) { const [fx, fy, fz, a, b] = this.fixed; c.position.set(fx, fy, fz); c.rotation.set(b, a, 0, 'YXZ'); wantFov = 55; }
    else if (this.missileCam(sim, dt)) wantFov = 74;
    else if (this.orbit || !p.alive) {
      const a = this.t * 0.07, r = p.alive ? 9 : 24;
      this.pos.set(x + Math.sin(a) * r, y + (p.alive ? 1.4 : 10), z + Math.cos(a) * r);
      c.position.lerp(this.pos, p.alive ? 1 : 1 - Math.exp(-2 * dt)); this.clear(c.position, x, y, z); this.look.set(x, y - 0.2, z); c.up.set(0, 1, 0); c.lookAt(this.look);
    } else if (this.mode === 'fpv') {
      const lr = lerp(p.pleanR, p.leanR, alpha), lf = lerp(p.pleanF, p.leanF, alpha), hum = 0.0012 * (0.4 + p.load);
      this.roll = damp(this.roll, -lr * 0.42, 14, dt);
      c.position.set(x + dx * 0.25, y + 0.05, z + dz * 0.25);
      c.rotation.set(pitch - lf * 0.05 + Math.sin(this.t * 93) * hum, yaw + Math.sin(this.t * 71) * hum, this.roll, 'YXZ');
    } else {
      // The spring trails position error, never direction, so the crosshair stays honest.
      const k = p.boost > 0 ? 0.07 : 0.045;
      this.off.x = damp(this.off.x, clamp(-p.vx * k, -2.4, 2.4), 6, dt); this.off.y = damp(this.off.y, clamp(-p.vy * k, -0.9, 0.9), 6, dt); this.off.z = damp(this.off.z, clamp(-p.vz * k, -2.4, 2.4), 6, dt);
      const b = CHASE.back * this.portrait * p.spec.size ** 0.5;
      this.pos.set(x - dx * b + this.off.x, y + CHASE.up - dy * b + this.off.y, z - dz * b + this.off.z);
      this.clear(this.pos, x, y + 0.8, z);
      c.position.copy(this.pos); this.roll = damp(this.roll, -p.leanR * 0.12, 8, dt); c.rotation.set(pitch, yaw, this.roll, 'YXZ');
    }
    const s = this.trauma * this.trauma * this.shakeScale;
    if (s > 0.0005) { const f = this.t * 31; c.rotateZ(Math.sin(f * 1.1) * s * 0.05); c.rotateX((Math.sin(f * 1.7) + Math.sin(f * 0.6)) * s * 0.022); c.rotateY((Math.sin(f * 1.3) + Math.cos(f * 0.8)) * s * 0.022); }
    this.fov = damp(this.fov, wantFov * this.portrait, 7, dt);
    if (Math.abs(c.fov - this.fov) > 0.02) { c.fov = this.fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
  private missileCam(sim: Sim, dt: number): boolean {
    if (this.follow < 0) return false;
    const m = sim.projectiles[this.follow]!, c = this.cam;
    if (m.active && m.serial === this.followSerial) {
      const v = Math.hypot(m.vx, m.vy, m.vz) || 1;
      this.pos.set(m.x - (m.vx / v) * 5, m.y - (m.vy / v) * 5 + 1.1, m.z - (m.vz / v) * 5);
      this.pos.y = Math.max(this.pos.y, this.world.ground(this.pos.x, this.pos.z) + 0.8);
      c.position.lerp(this.pos, 1 - Math.exp(-16 * dt)); this.look.set(m.x + (m.vx / v) * 20, m.y + (m.vy / v) * 20, m.z + (m.vz / v) * 20); c.up.set(0, 1, 0); c.lookAt(this.look);
      return true;
    }
    // Linger on the impact, pulling back so the blast stays in frame.
    this.hold -= dt;
    this.pos.copy(this.look).sub(c.position); const d = this.pos.length();
    if (d < 26) c.position.addScaledVector(this.pos, (-dt * 22) / Math.max(1, d)); c.position.y = Math.max(c.position.y + dt * 4, this.world.ground(c.position.x, c.position.z) + 2);
    if (this.hold <= 0) this.follow = -1;
    return true;
  }
  /** Pulls a camera position toward its subject until terrain and buildings are out of the way. */
  private clear(p: THREE.Vector3, x: number, y: number, z: number): void {
    const dx = p.x - x, dy = p.y - y, dz = p.z - z, d = Math.hypot(dx, dy, dz) || 1;
    const h = this.world.raycast(x, y, z, dx / d, dy / d, dz / d, d + 0.5, 1.5);
    if (h.t >= 0) { const k = Math.max(0.4, h.t - 0.5) / d; if (k < 1) p.set(x + dx * k, y + dy * k, z + dz * k); }
    p.y = Math.max(p.y, this.world.ground(p.x, p.z) + 0.55);
  }
}
