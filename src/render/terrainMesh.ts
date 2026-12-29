import * as THREE from 'three';
import { BASE, MAP } from '../config/worldmap';
import { Noise2D } from '../core/noise';
import { clamp, smoothstep } from '../core/math';
import type { Terrain } from '../world/terrain';
import { G, patch } from './shaderCommon';

const CELLS = 64, LODS = 4;
interface Chunk { mesh: THREE.Mesh; x: number; z: number; lod: number }

const GROUND_FRAG = /* glsl */ `
uniform sampler2D uMask, uPave; float gPave;
vec4 gMask; float gSlope; vec3 gN; float gNear;
float hN(vec2 p) { return texture2D(uNoise, p).b; }
`;
const GROUND_COLOR = /* glsl */ `
vec2 muv = (vWp.xz + ${MAP.half.toFixed(1)}) / ${MAP.size.toFixed(1)};
gMask = texture2D(uMask, muv);
gN = normalize(vOn); gSlope = 1.0 - gN.y;
float dist = length(vWp - cameraPosition);
gNear = 1.0 - smoothstep(18.0, 95.0, dist);
vec4 nA = texture2D(uNoise, vWp.xz / 210.0);
vec4 nB = texture2D(uNoise, vWp.zx / 57.0 + 0.37);
vec4 nC = texture2D(uNoise, vWp.xz / 9.0);
vec4 nD = texture2D(uNoise, vWp.xz / 2.3);
float macro = nA.r * 0.6 + nB.r * 0.4;
vec3 sand = mix(vec3(0.50, 0.325, 0.175), vec3(0.66, 0.475, 0.275), macro);
sand = mix(sand, vec3(0.56, 0.325, 0.18), smoothstep(0.50, 0.75, nA.g) * 0.7);
vec3 gravel = mix(vec3(0.27, 0.205, 0.145), vec3(0.45, 0.35, 0.25), nC.g * 0.6 + nD.b * 0.4);
// Layered cliffs: broad colour bands, thin hard ledges and cracks projected from the side.
vec2 cuv = abs(gN.x) > abs(gN.z) ? vec2(vWp.z, vWp.y) : vec2(vWp.x, vWp.y);
float bend = nB.r * 5.0 + nA.g * 6.0;
float strata = texture2D(uNoise, vec2((vWp.y + bend) / 38.0, 0.31)).r;
float ledge = texture2D(uNoise, vec2((vWp.y + bend) / 13.0, 0.72)).g;
float fine = texture2D(uNoise, cuv / vec2(17.0, 23.0)).a;
float grit = texture2D(uNoise, cuv / 4.3).g;
vec3 rock = mix(vec3(0.235, 0.125, 0.078), vec3(0.50, 0.315, 0.19), smoothstep(0.28, 0.68, strata));
rock = mix(rock, vec3(0.56, 0.40, 0.27), smoothstep(0.62, 0.74, ledge) * 0.6);
rock *= (0.62 + 0.55 * smoothstep(0.2, 0.75, fine)) * (0.84 + 0.32 * grit);
float rockW = clamp(gMask.b * smoothstep(0.05, 0.24, gSlope + (nC.g - 0.5) * 0.12) * 1.25 + smoothstep(0.24, 0.42, gSlope + (nB.g - 0.5) * 0.1), 0.0, 1.0);
float gravelW = clamp(smoothstep(0.45, 0.75, nB.g * 0.55 + nA.a * 0.35 + gMask.b * 0.5) * (1.0 - smoothstep(0.0, 0.2, gSlope) * 0.4), 0.0, 1.0);
vec3 col = mix(sand, gravel, gravelW * 0.75);
col = mix(col, rock, rockW);
float speck = smoothstep(0.62, 0.86, nD.b) * gNear;
col *= 1.0 - speck * 0.22 * (0.35 + gravelW);
col *= 0.9 + 0.2 * mix(0.5, nC.b, gNear);
// Packed base pads and dirt roads with two wheel ruts baked in by the mask profile.
vec3 pad = mix(vec3(0.315, 0.245, 0.175), vec3(0.455, 0.36, 0.26), nB.r * 0.6 + nC.g * 0.4);
col = mix(col, pad, gMask.g * 0.85);
// Base paving: concrete slabs with dark joints, stained and half buried in sand.
float pave = texture2D(uPave, muv).r; vec2 slab = abs(fract(vWp.xz / 6.0) - 0.5);
float joint = smoothstep(0.482, 0.494, max(slab.x, slab.y)) * (1.0 - smoothstep(60.0, 150.0, dist)); vec2 sid = floor(vWp.xz / 6.0);
vec3 conc = vec3(0.335, 0.30, 0.25) * (0.86 + 0.2 * fract(sin(dot(sid, vec2(12.9, 78.2))) * 437.5)) * (0.78 + 0.4 * nC.g) * (1.0 - 0.35 * smoothstep(0.55, 0.8, nB.g)) * (1.0 - joint * 0.5);
float sandOver = smoothstep(0.50, 0.66, nB.r * 0.65 + nC.r * 0.35);
gPave = smoothstep(0.35, 0.65, pave) * (1.0 - sandOver * 0.75); col = mix(col, conc, gPave);
float ruts = smoothstep(0.25, 0.55, gMask.r) * (1.0 - smoothstep(0.62, 0.9, gMask.r)) + smoothstep(0.96, 1.0, gMask.r) * 0.35;
vec3 roadC = mix(vec3(0.33, 0.24, 0.16), vec3(0.42, 0.31, 0.21), nC.r);
col = mix(col, roadC, smoothstep(0.05, 0.45, gMask.r + (nC.g - 0.5) * 0.25) * 0.85 * (1.0 - gPave));
col *= 1.0 - ruts * 0.3 * (1.0 - gPave);
diffuseColor.rgb = col;
`;
const GROUND_NORMAL = /* glsl */ `
{
  float e = 0.045;
  vec2 p = vWp.xz;
  // Wind ripples run across the slope of open sand only.
  float rp = (p.x * 0.55 + p.y * 0.84) * 2.6 + texture2D(uNoise, p / 34.0).r * 16.0;
  float ripMask = (1.0 - rockW) * (1.0 - gravelW * 0.8) * (1.0 - max(gMask.r, gMask.g)) * gNear * (1.0 - gPave);
  vec2 rip = vec2(0.55, 0.84) * cos(rp) * 0.11 * ripMask;
  vec2 grain = vec2(nD.b - texture2D(uNoise, (p + vec2(e, 0.0)) / 2.3).b, nD.b - texture2D(uNoise, (p + vec2(0.0, e)) / 2.3).b) * 0.42 * (1.0 - smoothstep(8.0, 34.0, dist));
  vec2 mid = vec2(nC.g - texture2D(uNoise, (p + vec2(0.3, 0.0)) / 9.0).g, nC.g - texture2D(uNoise, (p + vec2(0.0, 0.3)) / 9.0).g) * (0.24 + rockW * 0.75 + gravelW * 0.4);
  vec3 wn = normalize(gN + vec3(rip.x + grain.x + mid.x, (rockW > 0.05 ? (ledge - 0.5) * 0.9 * rockW : 0.0), rip.y + grain.y + mid.y));
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}
`;

export function groundMask(t: Terrain): THREE.DataTexture {
  const n = t.n, d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    d[i * 4] = t.road[i]! * 255; d[i * 4 + 1] = t.pad[i]! * 255; d[i * 4 + 2] = t.rock[i]! * 255; d[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(d, n, n);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}
/** Paved apron, plaza and inner roads of the main base. */
function paveMask(t: Terrain): THREE.DataTexture {
  const n = t.n, d = new Uint8Array(n * n), box = (x0: number, z0: number, x1: number, z1: number): void => {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * MAP.cell - MAP.half - BASE.x, z = j * MAP.cell - MAP.half - BASE.z; if (x >= x0 && x <= x1 && z >= z0 && z <= z1) d[j * n + i] = 255; }
  };
  box(-128, -106, 16, -50); box(-150, -8, 60, 8); box(-8, -50, 8, 122); box(-30, -30, 32, 30); box(8, -8, 86, 6); box(74, -92, 96, 8); box(50, -98, 116, -44); box(84, -20, 128, 44);
  const tex = new THREE.DataTexture(d, n, n, THREE.RedFormat); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}
export function heightTexture(t: Terrain): THREE.DataTexture {
  const half = new Uint16Array(t.height.length);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(t.height[i]!);
  const tex = new THREE.DataTexture(half, t.n, t.n, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}

/** Chunked terrain with four index-only LODs; skirts hide the seams between levels. */
export class TerrainMesh {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  private readonly chunks: Chunk[] = [];
  private readonly indices: THREE.BufferAttribute[] = [];

  constructor(private readonly t: Terrain) {
    this.material = patch(new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0 }), {
      key: 'ground', fragmentPars: GROUND_FRAG, color: GROUND_COLOR, normal: GROUND_NORMAL,
      heat: '0.075 + 0.045 * nA.r + 0.05 * rockW + 0.03 * gMask.r + 0.03 * nC.g',
      uniforms: { uMask: { value: groundMask(t) }, uPave: { value: paveMask(t) } },
    });
    for (let l = 0; l < LODS; l++) this.indices.push(this.buildIndex(1 << l));
    const count = (t.n - 1) / CELLS;
    for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) this.chunks.push(this.buildChunk(i, j));
    this.group.add(this.buildHorizon());
  }
  private buildIndex(step: number): THREE.BufferAttribute {
    const w = CELLS + 1, idx: number[] = [];
    for (let j = 0; j < CELLS; j += step) for (let i = 0; i < CELLS; i += step) {
      const a = j * w + i, b = a + step, c = a + step * w, d = c + step;
      idx.push(a, c, b, b, c, d);
    }
    // Skirt vertices follow the grid: four edges of w vertices each.
    const base = w * w;
    const edge = (e: number, at: (k: number) => number, flip: boolean): void => {
      for (let k = 0; k < CELLS; k += step) {
        const a = at(k), b = at(k + step), sa = base + e * w + k, sb = base + e * w + k + step;
        if (flip) idx.push(a, sa, b, b, sa, sb); else idx.push(a, b, sa, b, sb, sa);
      }
    };
    edge(0, (k) => k, false); edge(1, (k) => CELLS * w + k, true); edge(2, (k) => k * w, true); edge(3, (k) => k * w + CELLS, false);
    return new THREE.BufferAttribute(new Uint16Array(idx), 1);
  }
  private buildChunk(ci: number, cj: number): Chunk {
    const { t } = this, w = CELLS + 1, total = w * w + 4 * w, pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
    const put = (k: number, gi: number, gj: number, drop: number): void => {
      const x = gi * MAP.cell - MAP.half, z = gj * MAP.cell - MAP.half, h = (i: number, j: number): number => t.height[clamp(j, 0, t.n - 1) * t.n + clamp(i, 0, t.n - 1)]!;
      pos[k * 3] = x; pos[k * 3 + 1] = h(gi, gj) - drop; pos[k * 3 + 2] = z;
      const nx = h(gi - 1, gj) - h(gi + 1, gj), nz = h(gi, gj - 1) - h(gi, gj + 1), ny = 2 * MAP.cell, l = Math.hypot(nx, ny, nz);
      nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
    };
    const i0 = ci * CELLS, j0 = cj * CELLS;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) put(j * w + i, i0 + i, j0 + j, 0);
    for (let k = 0; k < w; k++) {
      put(w * w + k, i0 + k, j0, 7); put(w * w + w + k, i0 + k, j0 + CELLS, 7);
      put(w * w + 2 * w + k, i0, j0 + k, 7); put(w * w + 3 * w + k, i0 + CELLS, j0 + k, 7);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(this.indices[LODS - 1]!);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.receiveShadow = true; mesh.castShadow = true;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    return { mesh, x: (i0 + CELLS / 2) * MAP.cell - MAP.half, z: (j0 + CELLS / 2) * MAP.cell - MAP.half, lod: LODS - 1 };
  }
  /** Far ridgelines beyond the playable square. */
  private buildHorizon(): THREE.Mesh {
    const ns = new Noise2D(5150), rings = 11, seg = 160, pos: number[] = [], idx: number[] = [];
    for (let r = 0; r <= rings; r++) for (let s = 0; s <= seg; s++) {
      const f = r / rings, a = (s % seg) / seg * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const sq = 1 / Math.max(Math.abs(c), Math.abs(sn)), rad = (735 + 1900 * f * f) * (sq + (1 - sq) * Math.min(1, f * 1.6));
      const x = c * rad, z = sn * rad;
      const h = r === 0 ? 20 : 30 + smoothstep(0, 0.35, f) * (ns.ridged(x / 520, z / 520, 4) * 165 - 35) + smoothstep(0.5, 1, f) * 95 * ns.ridged(x / 900 + 4, z / 900, 3);
      pos.push(x, h, z);
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = patch(new THREE.MeshStandardMaterial({ roughness: 1, color: 0x8a5f40 }), {
      key: 'horizon', heat: '0.12',
      color: 'float st = texture2D(uNoise, vec2(vWp.y / 90.0, (vWp.x + vWp.z) / 3000.0)).r; float rn = texture2D(uNoise, vWp.xz / 260.0).a; diffuseColor.rgb *= 0.55 + 0.5 * st + 0.35 * (rn - 0.5);',
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.name = 'horizon';
    return mesh;
  }
  /** Picks a detail level per chunk; `detail` scales the switch distances. */
  update(cam: THREE.Vector3, detail: number, castRange: number): void {
    for (const c of this.chunks) {
      const d = Math.max(0, Math.hypot(cam.x - c.x, cam.z - c.z) - 100);
      const lod = d < 70 * detail ? 0 : d < 230 * detail ? 1 : d < 520 * detail ? 2 : 3;
      c.mesh.castShadow = d < castRange;
      if (lod !== c.lod) { c.lod = lod; c.mesh.geometry.setIndex(this.indices[lod]!); }
    }
  }
}
void G;
