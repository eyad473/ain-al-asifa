import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import type { TimeOfDay } from '../config/conditions';
import { LIGHTING, type Lighting } from '../config/lighting';
import type { Quality } from '../config/quality';
import { MAP } from '../config/worldmap';
import { damp } from '../core/math';
import { Debris } from '../fx/debris';
import { Decals } from '../fx/decals';
import { Effects } from '../fx/effects';
import { Particles, PT } from '../fx/particles';
import { ProjectileFx } from '../fx/trails';
import { makeHardMaterial } from '../models/material';
import type { Sim } from '../entities/sim';
import type { World } from '../world/world';
import { CameraRig } from './cameraRig';
import { InstancePool } from './instances';
import { makeRotorPool, PlayerView } from './playerView';
import { Post } from './post';
import { Scenery } from './scenery';
import { G, makeNoiseTexture, PATCHED } from './shaderCommon';
import { LampGlow, lampTexture } from './lamps';
import { Sky } from './sky';
import { heightTexture, TerrainMesh } from './terrainMesh';
import { UnitViews } from './unitViews';

const col = new THREE.Color();
const chunks = { frag: THREE.ShaderChunk.lights_fragment_begin, pars: THREE.ShaderChunk.lights_pars_begin };

export interface FrameStats { calls: number; tris: number; particles: number; units: number }

/** Owns the GPU side of the game. Rebuilt whole when the quality preset changes. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  readonly effects: Effects;
  readonly post: Post;
  readonly stats: FrameStats = { calls: 0, tris: 0, particles: 0, units: 0 };
  /** Live resolution multiplier driven by the performance governor. */
  scale = 1;
  shadowsOn = true;
  plantScale = 1;
  reduceFlash = false;
  thermal = false;
  private readonly sky = new Sky(); private readonly terrain: TerrainMesh; private readonly scenery: Scenery;
  private readonly units: UnitViews; private readonly player: PlayerView; private readonly fx: Particles; private readonly decals: Decals; private readonly debris: Debris; private readonly shots: ProjectileFx; private readonly rotor: InstancePool;
  private readonly lamps: LampGlow;
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x886644, 1);
  private readonly sun: THREE.DirectionalLight | null = null; private readonly csm: CSM | null = null;
  private readonly sunDir = new THREE.Vector3(0, 1, 0);
  private light: Lighting = LIGHTING.dawn; private tod: TimeOfDay = 'dawn';
  private env: THREE.WebGLRenderTarget | null = null; private width = 1; private height = 1;
  private hurt = 0; private staticAmt = 0; private coolAt = 0; private gustAt = 0; private fogNow = 0.001;

  constructor(readonly renderer: THREE.WebGLRenderer, readonly world: World, readonly q: Quality) {
    PATCHED.clear();
    renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = false; renderer.info.autoReset = false;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    G.uNoise.value ??= makeNoiseTexture(); G.uHeightMap.value ??= heightTexture(world.terrain); G.uLampMap.value ??= lampTexture(world);
    this.rig = new CameraRig(world);
    const hard = makeHardMaterial();
    this.terrain = new TerrainMesh(world.terrain); this.scenery = new Scenery(this.scene, hard, world);
    this.fx = new Particles(q.particles, MAP.half); this.decals = new Decals(world.terrain); this.debris = new Debris(this.scene, hard, world, this.fx); this.shots = new ProjectileFx(this.fx);
    this.effects = new Effects(this.scene, this.fx, this.decals, this.debris, world, q.lights); this.effects.detail = q.id === 'high' ? 1 : q.id === 'medium' ? 0.75 : 0.5;
    this.rotor = makeRotorPool(this.scene);
    this.units = new UnitViews(this.scene, hard, this.rotor, world, this.fx, this.decals); this.player = new PlayerView(this.scene, hard, this.rotor, this.fx);
    this.lamps = new LampGlow(world); this.scene.add(this.lamps.points);
    this.scene.add(this.sky.mesh, this.terrain.group, this.decals.group, this.fx.mesh, this.hemi);
    if (q.cascades > 1) {
      this.csm = new CSM({ camera: this.rig.cam, parent: this.scene, cascades: q.cascades, maxFar: q.shadowRange, mode: 'custom', shadowMapSize: q.shadow, lightNear: 1, lightFar: 900, lightMargin: 260, customSplitsCallback: (_n: number, _a: number, _f: number, t: number[]) => { t.push(0.075, 0.29, 1); } });
      this.csm.lights.forEach((l, i) => { l.shadow.bias = -0.00025 * (1 + i); l.shadow.normalBias = 0.05 + i * 0.14; });
      for (const m of PATCHED) { const mine = m.onBeforeCompile; this.csm.setupMaterial(m); const theirs = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { theirs.call(m, s, r); mine.call(m, s, r); }; }
    } else {
      THREE.ShaderChunk.lights_fragment_begin = chunks.frag; THREE.ShaderChunk.lights_pars_begin = chunks.pars;
      const s = new THREE.DirectionalLight(0xffffff, 3), r = q.shadowRange * 0.5;
      s.castShadow = true; s.shadow.mapSize.set(q.shadow, q.shadow); s.shadow.camera.left = s.shadow.camera.bottom = -r; s.shadow.camera.right = s.shadow.camera.top = r; s.shadow.camera.near = 1; s.shadow.camera.far = 620; s.shadow.bias = -0.0004; s.shadow.normalBias = 0.09;
      this.scene.add(s, s.target); this.sun = s;
    }
    this.post = new Post(q.msaa, q.bloom);
  }

  setLighting(tod: TimeOfDay): void {
    const l = LIGHTING[tod]; this.light = l; this.tod = tod;
    this.sunDir.set(Math.sin(l.az) * Math.cos(l.el), Math.sin(l.el), -Math.cos(l.az) * Math.cos(l.el));
    G.uSunDir.value.copy(this.sunDir); G.uSunColor.value.set(l.sun).multiplyScalar(l.sunPower * 0.42);
    G.uFogColor.value.set(l.fog); G.uFogGlow.value.set(l.fogGlow); G.uFogDensity.value = this.fogNow = l.fogDensity; G.uFogBase.value = 10; G.uCloudShade.value = tod === 'storm' ? 0.2 : l.clouds * 0.75; G.uLamps.value = l.lamps;
    this.lamps.points.visible = l.lamps > 0.2;
    this.sky.apply(l, tod === 'storm' ? 1 : 0);
    this.hemi.color.set(l.sky).lerp(col.set(l.shadowTint), 0.3); this.hemi.groundColor.set(l.ground); this.hemi.intensity = l.ambient * (this.q.env ? 0.92 : 1.15);
    for (const s of this.csm ? this.csm.lights : [this.sun!]) { s.color.set(l.sun); s.intensity = l.sunPower; }
    if (this.csm) this.csm.lightDirection.copy(this.sunDir).negate();
    this.fx.setAmbient(col.set(l.sky).lerp(new THREE.Color(l.ground), 0.35).multiplyScalar(l.ambient * 0.42));
    this.post.out.uniforms.uExposure!.value = l.exposure; this.post.out.uniforms.uBloom!.value = l.bloom * 0.14;
    if (this.q.env) this.bakeEnv();
    this.scenery.invalidate();
  }
  /** Reflections and soft ambient from the current sky. */
  private bakeEnv(): void {
    const s = new THREE.Scene(), gen = new THREE.PMREMGenerator(this.renderer); s.add(this.sky.mesh);
    const lens = G.uThermal.value; G.uThermal.value = 0;
    this.env?.dispose(); this.env = gen.fromScene(s, 0, 0.1, 10); G.uThermal.value = lens;
    this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.5; this.scene.add(this.sky.mesh); gen.dispose();
  }

  resize(w: number, h: number): void {
    this.width = w; this.height = h; this.applySize();
    this.rig.resize(w / h); this.csm?.updateFrustums();
  }
  private applySize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.maxDpr) * this.scale;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(this.width, this.height, false);
    this.post.setSize(Math.max(2, Math.round(this.width * dpr)), Math.max(2, Math.round(this.height * dpr)));
  }
  /** Fraction of the preset's particle detail, set by the governor. */
  setEffects(k: number): void { this.effects.detail = (this.q.id === 'high' ? 1 : this.q.id === 'medium' ? 0.75 : 0.5) * k; }
  setScale(s: number): void { if (Math.abs(s - this.scale) < 0.01) return; this.scale = s; this.applySize(); }

  /** Drops all marks and particles between missions. */
  reset(): void { this.effects.clear(); this.rig.snap(); this.hurt = this.staticAmt = 0; this.scenery.invalidate(); }
  onHurt(amount: number): void { this.hurt = Math.min(1, this.hurt + amount * 0.035); this.staticAmt = Math.min(1, this.staticAmt + amount * 0.03); this.rig.shake(Math.min(0.7, amount * 0.035)); }

  render(sim: Sim, alpha: number, dt: number): void {
    const { rig, renderer: r, effects: ef } = this, cam = rig.cam;
    G.uTime.value += dt; G.uThermal.value = this.thermal ? 1 : 0; G.uWind.value.set(sim.windX, sim.windZ);
    const fogWant = this.light.fogDensity * (this.tod === 'storm' ? 0.36 / Math.max(0.2, sim.cond.sight) : sim.cond.sight < 0.5 && this.tod === 'noon' ? 4.5 : 1);
    this.fogNow = damp(this.fogNow, fogWant, 0.6, dt); G.uFogDensity.value = this.fogNow;
    rig.update(sim, alpha, dt);
    const shade = InstancePool.shade;
    if (this.csm) { this.csm.update(); shade.r2 = Infinity; } else { this.followSun(cam); const s = this.sun!.target.position; shade.x = s.x; shade.z = s.z; shade.r2 = (this.q.shadowRange * 0.72) ** 2; }
    ef.cam.copy(cam.position); ef.update(dt);
    if (ef.shake > 0) { rig.shake(ef.shake); ef.shake = 0; }
    this.ambience(sim, cam, dt);
    this.shots.update(sim, alpha, dt);
    this.rotor.begin();
    this.units.update(sim, cam, alpha, dt, this.q.lodNear);
    this.player.update(sim, alpha, dt, rig.mode === 'fpv' && !rig.orbit && rig.follow < 0 && !rig.fixed);
    this.rotor.end();
    this.debris.update(dt);
    this.fx.update(dt, cam, sim.windX, sim.windZ);
    this.scenery.update(cam, this.q.lodNear, this.q.plants * this.plantScale, this.q.plantRange);
    this.terrain.update(cam.position, this.q.terrainLod, this.shadowsOn ? this.q.shadowRange * 0.8 : 0);
    if (sim.time > this.coolAt || sim.time < this.coolAt - 5) { this.coolAt = sim.time + 1; this.decals.cool(); }
    this.lens(sim, dt);
    r.shadowMap.autoUpdate = this.shadowsOn; r.info.reset();
    r.setRenderTarget(this.post.scene); r.clear(); r.render(this.scene, cam);
    this.stats.calls = r.info.render.calls; this.stats.tris = r.info.render.triangles;
    this.post.render(r); this.stats.calls = r.info.render.calls; this.decals.afterRender();
    this.stats.particles = this.fx.live; this.stats.units = this.units.visible;
  }
  private followSun(cam: THREE.PerspectiveCamera): void {
    const s = this.sun!, e = cam.matrixWorld.elements, ahead = this.q.shadowRange * 0.3, texel = this.q.shadowRange / this.q.shadow;
    // Snap to whole shadow texels so edges do not crawl while flying.
    const x = Math.round((cam.position.x - e[8]! * ahead) / (texel * 4)) * texel * 4, z = Math.round((cam.position.z - e[10]! * ahead) / (texel * 4)) * texel * 4;
    s.target.position.set(x, this.world.ground(x, z), z); s.position.copy(s.target.position).addScaledVector(this.sunDir, 300); s.target.updateMatrixWorld();
  }
  /** Wind-blown dust: light wisps normally, streaming sheets in the storm. */
  private ambience(sim: Sim, cam: THREE.Camera, dt: number): void {
    this.gustAt -= dt;
    if (this.gustAt > 0 || dt === 0) return;
    const storm = sim.cond.storm, w = Math.hypot(sim.windX, sim.windZ) || 1, k = this.effects.detail;
    this.gustAt = (storm ? 0.035 : w > 8 ? 0.06 : 0.28) / k;
    const a = Math.random() * 6.283, r = storm ? 10 + Math.random() * 60 : 25 + Math.random() * 110, x = cam.position.x + Math.cos(a) * r - sim.windX * 1.2, z = cam.position.z + Math.sin(a) * r - sim.windZ * 1.2, g = this.world.ground(x, z), c = G.uFogGlow.value;
    const y = storm ? Math.max(g + 0.5, cam.position.y + (Math.random() - 0.6) * 26) : g + 0.4 + Math.random();
    this.fx.spawn(storm && Math.random() < 0.5 ? PT.streak : PT.dust, x, y, z, sim.windX * 2.2, 0.2, sim.windZ * 2.2, storm ? 2.2 : 3.6, storm ? 0.02 : 1.6, storm ? 1.1 : 6.5, c.r * 0.8, c.g * 0.75, c.b * 0.7, storm ? 0.3 : 0.13, 0.2, 0, 2.2);
    if (storm && Math.random() < 0.6) this.fx.spawn(PT.dust, x, y, z, sim.windX * 2, 0.3, sim.windZ * 2, 3, 5, 13, 0.62, 0.42, 0.25, 0.24, 0.2, 0, 2.2);
  }
  private lens(sim: Sim, dt: number): void {
    const u = this.post.out.uniforms, p = sim.player, fpv = this.rig.mode === 'fpv' && this.rig.follow < 0 && !this.rig.orbit;
    this.hurt = Math.max(0, this.hurt - dt * 1.6);
    const crit = p.alive ? Math.max(0, 0.3 - p.hp / p.spec.hp) : 1;
    this.staticAmt = Math.max(p.alive && fpv ? crit * 0.5 : 0, this.staticAmt - dt * 1.4);
    this.effects.flash = Math.max(0, this.effects.flash - dt * 3.2);
    const calm = this.reduceFlash ? 0.15 : 1;
    u.uLens!.value = fpv ? 0.16 : 0.03; u.uStatic!.value = this.staticAmt * (fpv ? 1 : 0.3) * calm; u.uHurt!.value = this.hurt; u.uFlash!.value = this.effects.flash * calm;
  }
  /** Compiles every shader up front so the first explosion does not hitch. */
  async warm(): Promise<void> { await this.renderer.compileAsync(this.scene, this.rig.cam); }
  dispose(): void {
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Line).isLine) { m.geometry.dispose(); for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose(); if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); } });
    for (const l of this.csm ? this.csm.lights : [this.sun!]) l.dispose();
    this.post.dispose(); this.env?.dispose(); PATCHED.clear();
  }
}
