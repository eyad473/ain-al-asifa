import * as THREE from 'three';
import { MAP } from '../config/worldmap';
import type { World } from '../world/world';
import { COMMON_PARS, FOG_FN, G } from './shaderCommon';

/** Local [x, y, z] of each lamp and the radius of its pool. */
const LAMPS: Partial<Record<string, readonly [number, number, number, number, number][]>> = {
  pole: [[1.6, 8.7, 0, 15, 1]], gate: [[0, 5.1, 0, 9, 0.7]], barracks: [[-5, 2, 3.5, 7, 0.5], [0, 2, 3.5, 7, 0.5], [5, 2, 3.5, 7, 0.5]], hangar: [[0, 5, 14, 17, 0.9]], bunker: [[0, 2, 5, 9, 0.5]], tower: [[0, 7.6, 0, 11, 0.55]],
};
const each = (w: World, f: (x: number, y: number, z: number, r: number, k: number) => void): void => {
  for (const p of w.props) for (const [lx, ly, lz, r, k] of LAMPS[p.kind] ?? []) f(p.x + lx * p.cos + lz * p.sin, p.y + ly, p.z - lx * p.sin + lz * p.cos, r, k);
};

/** Every static lamp baked to one small texture, so lit ground at night costs a single fetch. */
export function lampTexture(world: World): THREE.DataTexture {
  const n = 768, cell = MAP.size / n, d = new Float32Array(n * n), out = new Uint16Array(n * n * 2);
  each(world, (x, _y, z, r, k) => {
    const ci = (x + MAP.half) / cell, cj = (z + MAP.half) / cell, R = Math.ceil(r / cell);
    for (let j = Math.floor(cj - R); j <= cj + R; j++) for (let i = Math.floor(ci - R); i <= ci + R; i++) {
      if (i < 0 || j < 0 || i >= n || j >= n) continue;
      const q = Math.min(1, Math.hypot(i + 0.5 - ci, j + 0.5 - cj) * cell / r); d[j * n + i]! += k * (1 - q * q) ** 2;
    }
  });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; out[k * 2] = THREE.DataUtils.toHalfFloat(Math.min(1.6, d[k]!)); out[k * 2 + 1] = THREE.DataUtils.toHalfFloat(world.terrain.heightAt((i + 0.5) * cell - MAP.half, (j + 0.5) * cell - MAP.half) / 200); }
  const t = new THREE.DataTexture(out, n, n, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Soft halos around the bulbs, one draw call. */
export class LampGlow {
  readonly points: THREE.Points;
  constructor(world: World) {
    const pos: number[] = [], size: number[] = [];
    each(world, (x, y, z, r, k) => { pos.push(x, y, z); size.push(r * 0.17 * k); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G },
      vertexShader: 'attribute float size; varying vec3 vWp; uniform float uTime; void main(){ vWp = position; vec4 v = viewMatrix * vec4(position, 1.0); v.xyz *= 1.0 - 0.6 / max(1.0, length(v.xyz)); gl_Position = projectionMatrix * v; gl_PointSize = clamp(size * projectionMatrix[1][1] * 700.0 / -v.z, 2.0, 160.0); }',
      fragmentShader: `${COMMON_PARS} varying vec3 vWp; ${FOG_FN} void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float k = pow(1.0 - r, 3.0) + 0.6 * smoothstep(0.16, 0.05, r); vec3 c = uThermal > 0.5 ? vec3(0.4) : vec3(2.6, 1.55, 0.7); gl_FragColor = vec4(c * k * uLamps * (1.0 - fogAmount(vWp, cameraPosition)), 1.0); }`,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 19;
  }
}
