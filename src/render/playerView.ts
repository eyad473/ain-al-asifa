import * as THREE from 'three';
import type { DroneId } from '../config/player';
import { CLUSTER } from '../config/combat';
import { damp, lerp } from '../core/math';
import { type Particles, PT } from '../fx/particles';
import { playerDrone, type DroneModel } from '../models/drones';
import type { Sim } from '../entities/sim';
import { InstancePool } from './instances';
import { patch } from './shaderCommon';

/** Spinning blades drawn as one translucent disc that smears with speed. */
export function makeRotorPool(scene: THREE.Object3D): InstancePool {
  const g = new THREE.RingGeometry(0.06, 1, 28, 1).rotateX(-Math.PI / 2); g.deleteAttribute('uv');
  const mat = patch(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.5 }), {
    key: 'rotor', vertexPars: 'attribute vec4 iState; varying vec4 vState;', vertex: 'vState = iState;', fragmentPars: 'varying vec4 vState;',
    color: /* glsl */ `
      float a = atan(vOp.z, vOp.x), r = length(vOp.xz); float blade = pow(abs(cos(a)), mix(260.0, 5.0, vState.y));
      diffuseColor.rgb = mix(vec3(0.05), vec3(0.42, 0.24, 0.10), smoothstep(0.93, 0.97, r));
      diffuseColor.a = mix(blade * 0.95, 0.10 + 0.32 * blade, vState.y) * smoothstep(1.0, 0.985, r);`,
    heat: '0.35',
  });
  const p = new InstancePool(scene, g, null, mat, 80, false);
  return p;
}

export class PlayerView {
  private readonly models = {} as Record<DroneId, { m: DroneModel; body: InstancePool; cam: InstancePool }>;
  private readonly m = new THREE.Matrix4(); private readonly t = new THREE.Matrix4(); private readonly out = new THREE.Matrix4(); private readonly e = new THREE.Euler(0, 0, 0, 'YXZ'); private readonly s = new THREE.Vector3();
  private readonly ring: THREE.LineLoop; private readonly ringPos: THREE.BufferAttribute;
  private gx = 0; private gy = 0; private emit = 0; private spin = 0;
  clusterVisible = false;

  constructor(scene: THREE.Object3D, mat: THREE.Material, private readonly rotor: InstancePool, private readonly fx: Particles) {
    for (const id of ['light', 'balanced', 'heavy'] as const) { const m = playerDrone(id); this.models[id] = { m, body: new InstancePool(scene, m.body[0], m.body[1], mat, 2), cam: new InstancePool(scene, m.camera[0], m.camera[1], mat, 2) }; }
    const g = new THREE.BufferGeometry(); this.ringPos = new THREE.BufferAttribute(new Float32Array(56 * 3), 3); g.setAttribute('position', this.ringPos);
    this.ring = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: new THREE.Color(3.2, 1.35, 0.4), transparent: true, opacity: 0.85, depthTest: false }));
    this.ring.frustumCulled = false; this.ring.visible = false; this.ring.renderOrder = 30; scene.add(this.ring);
  }
  update(sim: Sim, alpha: number, dt: number, hidden: boolean): void {
    for (const k of Object.values(this.models)) { k.body.begin(); k.cam.begin(); }
    const p = sim.player, dmg = 1 - p.hp / p.spec.hp;
    this.spin += dt * (28 + p.load * 30);
    const x = lerp(p.px, p.x, alpha), y = lerp(p.py, p.y, alpha), z = lerp(p.pz, p.z, alpha);
    if (p.alive && !hidden) {
      const yaw = p.yaw + sim.controls.dyaw, wob = dmg > 0.5 ? Math.sin(sim.time * 23) * 0.03 * dmg : 0;
      this.draw(p.spec.id, x, y, z, yaw, -lerp(p.pleanF, p.leanF, alpha) + wob, -lerp(p.pleanR, p.leanR, alpha) + wob, p.spec.size * 1.25, dmg * 0.7, p.pitch, dt);
    }
    if (p.alive && p.has('wingman')) this.draw('light', lerp(p.pwingX, p.wingX, alpha), lerp(p.pwingY, p.wingY, alpha), lerp(p.pwingZ, p.wingZ, alpha), p.yaw, -p.leanF, -p.leanR, 0.72, 0, p.pitch, dt);
    for (const k of Object.values(this.models)) { k.body.end(); k.cam.end(); }
    this.damageFx(sim, x, y, z, dmg, dt, hidden);
    this.clusterRing(sim);
  }
  private draw(id: DroneId, x: number, y: number, z: number, yaw: number, rx: number, rz: number, size: number, char: number, look: number, dt: number): void {
    const k = this.models[id];
    this.m.makeRotationFromEuler(this.e.set(rx, yaw, rz)).scale(this.s.setScalar(size)).setPosition(x, y, z);
    k.body.add(this.m, char * 0.6, 1, 0, 0.2);
    // The gimbal cancels airframe lean with a little lag.
    this.gx = damp(this.gx, look - rx, 12, dt); this.gy = damp(this.gy, -rz * 0.6, 12, dt);
    this.t.makeRotationFromEuler(this.e.set(this.gx, 0, this.gy)).setPosition(0, -0.05, -0.47); k.cam.add(this.out.multiplyMatrices(this.m, this.t), 0, 0.6, 0, 0.2);
    k.m.rotors.forEach(([rx2, ry, rz2], i) => { this.t.makeRotationY(this.spin * (i & 1 ? 1 : -1) + i).scale(this.s.setScalar(k.m.rotorR)).setPosition(rx2, ry + 0.06, rz2); this.rotor.add(this.out.multiplyMatrices(this.m, this.t), 0, 1, 0, 0); });
  }
  private damageFx(sim: Sim, x: number, y: number, z: number, dmg: number, dt: number, hidden: boolean): void {
    this.emit -= dt;
    if (!sim.player.alive || dmg < 0.4 || this.emit > 0 || hidden) return;
    this.emit = dmg > 0.72 ? 0.05 : 0.13;
    const sh = dmg > 0.72 ? 0.14 : 0.45;
    this.fx.spawn(PT.smoke, x, y + 0.1, z, 0, 0.7, 0, 1.1, 0.12, 0.8, sh, sh, sh, 0.38, 1.2, 0.3, 0.7);
    if (Math.random() < dmg * 0.35) this.fx.spawn(PT.streak, x, y, z, (Math.random() - 0.5) * 5, 1, (Math.random() - 0.5) * 5, 0.35, 0.015, 0.14, 5, 3, 1, 1, 0.5, -10, 0);
  }
  private clusterRing(sim: Sim): void {
    const w = sim.weapons, p = sim.player;
    this.clusterVisible = p.alive && p.clusters > 0 && p.agl > 7 && p.pitch < -0.12;
    this.ring.visible = this.clusterVisible;
    if (!this.clusterVisible) return;
    // Faint while merely flying low, clear when the pilot looks down to aim it.
    (this.ring.material as THREE.LineBasicMaterial).opacity = Math.min(0.85, 0.12 + Math.max(0, -p.pitch - 0.25) * 1.6);
    for (let i = 0; i < 56; i++) { const a = (i / 56) * Math.PI * 2, x = w.clusterX + Math.cos(a) * CLUSTER.spread, z = w.clusterZ + Math.sin(a) * CLUSTER.spread; this.ringPos.setXYZ(i, x, sim.world.ground(x, z) + 0.4, z); }
    this.ringPos.needsUpdate = true;
  }
}
