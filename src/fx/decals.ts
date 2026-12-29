import * as THREE from 'three';
import type { Terrain } from '../world/terrain';
import { patch } from '../render/shaderCommon';

const GRID = 6, VERTS = GRID * GRID, QUADS = (GRID - 1) * (GRID - 1);
const TRAILS = 900;
const FRAG = 'varying vec4 vDec;';
const material = (key: string, color: string): THREE.MeshStandardMaterial => patch(new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), {
  key, vertexPars: 'attribute vec4 aDec; varying vec4 vDec;', vertex: 'vDec = aDec;', fragmentPars: FRAG, color, heat: '0.14 + 0.5 * vDec.w',
});

/** Scorch marks and craters: small terrain-hugging patches in one ring buffer, so marks last all mission. */
export class Decals {
  readonly group = new THREE.Group();
  private readonly pos: THREE.BufferAttribute; private readonly dec: THREE.BufferAttribute;
  private readonly heat: Float32Array;
  private next = 0;
  private readonly tPos: THREE.BufferAttribute; private readonly tDec: THREE.BufferAttribute;
  private tNext = 0;

  constructor(private readonly t: Terrain, private readonly max = 150) {
    const [geo, pos, dec] = this.make(max * VERTS);
    const idx: number[] = [];
    for (let d = 0; d < max; d++) for (let j = 0; j < GRID - 1; j++) for (let i = 0; i < GRID - 1; i++) { const a = d * VERTS + j * GRID + i; idx.push(a, a + GRID, a + 1, a + 1, a + GRID, a + GRID + 1); }
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    this.pos = pos; this.dec = dec; this.heat = new Float32Array(max);
    const mesh = new THREE.Mesh(geo, material('scorch', /* glsl */ `
      float r = length(vDec.xy); vec4 n = texture2D(uNoise, vWp.xz / 5.0); float ang = atan(vDec.y, vDec.x);
      float ray = texture2D(uNoise, vec2(ang * 1.3, vDec.z * 9.0)).g;
      float edge = r + (n.g - 0.5) * 0.5 + (ray - 0.5) * 0.55;
      float burn = smoothstep(1.0, 0.25, edge);
      diffuseColor.rgb = mix(vec3(0.10, 0.075, 0.055), vec3(0.018, 0.015, 0.013), smoothstep(0.75, 0.2, edge));
      float rim = smoothstep(0.2, 0.3, r) * smoothstep(0.46, 0.34, r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.26, 0.17), rim * 0.55 * n.r);
      diffuseColor.a = burn * 0.92 * step(0.001, vDec.z);`));
    const [tg, tp, td] = this.make(TRAILS * 4);
    const ti: number[] = [];
    for (let i = 0; i < TRAILS; i++) ti.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    tg.setIndex(ti);
    this.tPos = tp; this.tDec = td;
    const trail = new THREE.Mesh(tg, material('trail', /* glsl */ `
      float bar = smoothstep(0.15, 0.4, abs(fract(vDec.y * 3.2) - 0.5) * 2.0); float side = smoothstep(1.0, 0.7, abs(vDec.x));
      diffuseColor.rgb = vec3(0.24, 0.165, 0.10); diffuseColor.a = side * (0.22 + 0.3 * bar) * vDec.z * (0.6 + 0.6 * texture2D(uNoise, vWp.xz / 7.0).g);`));
    for (const m of [mesh, trail]) { m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 2; this.group.add(m); }
    trail.renderOrder = 1;
  }
  private make(n: number): [THREE.BufferGeometry, THREE.BufferAttribute, THREE.BufferAttribute] {
    const g = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(new Float32Array(n * 3), 3), nn = new Float32Array(n * 3), d = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
    for (let i = 0; i < n; i++) nn[i * 3 + 1] = 1;
    p.setUsage(THREE.DynamicDrawUsage); d.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', p); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('aDec', d);
    return [g, p, d];
  }
  add(x: number, z: number, r: number): void {
    const d = this.next; this.next = (d + 1) % this.max;
    const P = this.pos.array as Float32Array, D = this.dec.array as Float32Array, seed = 0.1 + Math.random() * 0.9;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const k = d * VERTS + j * GRID + i, u = (i / (GRID - 1)) * 2 - 1, v = (j / (GRID - 1)) * 2 - 1, px = x + u * r, pz = z + v * r;
      P[k * 3] = px; P[k * 3 + 1] = this.t.heightAt(px, pz) + 0.05; P[k * 3 + 2] = pz;
      D[k * 4] = u; D[k * 4 + 1] = v; D[k * 4 + 2] = seed; D[k * 4 + 3] = 1;
    }
    this.heat[d] = 1;
    this.pos.addUpdateRange(d * VERTS * 3, VERTS * 3); this.pos.needsUpdate = true;
    this.dec.addUpdateRange(d * VERTS * 4, VERTS * 4); this.dec.needsUpdate = true;
  }
  /** One tread mark segment between two points, `w` wide. */
  trail(ax: number, az: number, bx: number, bz: number, w: number, dist: number, strength: number): void {
    const l = Math.hypot(bx - ax, bz - az) || 1, sx = (-(bz - az) / l) * w * 0.5, sz = ((bx - ax) / l) * w * 0.5, i = this.tNext; this.tNext = (i + 1) % TRAILS;
    const P = this.tPos.array as Float32Array, D = this.tDec.array as Float32Array;
    const put = (k: number, x: number, z: number, u: number, v: number): void => { const o = i * 4 + k; P[o * 3] = x; P[o * 3 + 1] = this.t.heightAt(x, z) + 0.035; P[o * 3 + 2] = z; D[o * 4] = u; D[o * 4 + 1] = v; D[o * 4 + 2] = strength; D[o * 4 + 3] = 0; };
    put(0, ax - sx, az - sz, -1, dist); put(1, ax + sx, az + sz, 1, dist); put(2, bx - sx, bz - sz, -1, dist + l); put(3, bx + sx, bz + sz, 1, dist + l);
    this.tPos.addUpdateRange(i * 12, 12); this.tPos.needsUpdate = true; this.tDec.addUpdateRange(i * 16, 16); this.tDec.needsUpdate = true;
  }
  /** Craters cool in the thermal camera over about twenty seconds. */
  cool(): void {
    const D = this.dec.array as Float32Array;
    for (let d = 0; d < this.max; d++) {
      if (this.heat[d]! <= 0) continue;
      this.heat[d] = Math.max(0, this.heat[d]! - 0.05);
      for (let k = 0; k < VERTS; k++) D[(d * VERTS + k) * 4 + 3] = this.heat[d]!;
      this.dec.addUpdateRange(d * VERTS * 4, VERTS * 4); this.dec.needsUpdate = true;
    }
  }
  /** Upload ranges accumulate per frame and must be dropped after rendering. */
  afterRender(): void { for (const a of [this.pos, this.dec, this.tPos, this.tDec]) a.clearUpdateRanges(); }
  clear(): void {
    for (const a of [this.pos, this.dec, this.tPos, this.tDec]) { (a.array as Float32Array).fill(0); a.clearUpdateRanges(); a.needsUpdate = true; }
    this.heat.fill(0); this.next = this.tNext = 0;
  }
}
void QUADS;
