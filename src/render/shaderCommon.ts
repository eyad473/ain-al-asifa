import * as THREE from 'three';

/** Uniforms shared by every material, updated once per frame. */
export const G = {
  uTime: { value: 0 },
  uThermal: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uFogColor: { value: new THREE.Color() },
  uFogGlow: { value: new THREE.Color() },
  uFogDensity: { value: 0.001 },
  uFogBase: { value: 0 },
  uCloudShade: { value: 0.35 },
  uWind: { value: new THREE.Vector2(2, 1) },
  uLamps: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
  uHeightMap: { value: null as THREE.Texture | null },
  /** Baked lamp light: R intensity on the ground plane, G ground height / 200. */
  uLampMap: { value: null as THREE.Texture | null },
};

export const COMMON_PARS = /* glsl */ `
uniform float uTime, uThermal, uFogDensity, uFogBase, uCloudShade, uLamps;
uniform vec3 uSunDir, uSunColor, uFogColor, uFogGlow;
uniform vec2 uWind;
uniform sampler2D uNoise, uLampMap;
vec3 lampLight(vec3 wp){ vec2 l = texture2D(uLampMap, wp.xz / 1536.0 + 0.5).rg; return vec3(1.0, 0.63, 0.30) * l.r * uLamps * smoothstep(13.0, 3.0, wp.y - l.g * 200.0); }
`;
/** Distance fog with a height term; colour leans toward the sun so silhouettes glow at dawn. */
export const FOG_FN = /* glsl */ `
float fogAmount(vec3 wp, vec3 cam) {
  vec3 d = wp - cam; float dist = length(d);
  float h = clamp((max(wp.y, cam.y * 0.5) - uFogBase) / 120.0, 0.0, 1.0);
  float dens = uFogDensity * mix(1.35, 0.55, h) * mix(1.0, 0.22, uThermal);
  float f = dens * dist;
  return 1.0 - exp(-f * (0.55 + f * 0.6));
}
vec3 fogTint(vec3 dir) {
  float s = max(dot(dir, uSunDir), 0.0);
  return mix(uFogColor, uFogGlow, pow(s, 5.0) * 0.85 + pow(s, 1.5) * 0.15);
}
vec3 applyFog(vec3 col, vec3 wp, vec3 cam) {
  float f = fogAmount(wp, cam);
  if (uThermal > 0.5) return mix(col, vec3(0.045), f);
  return mix(col, fogTint(normalize(wp - cam)), f);
}
float cloudShadow(vec3 wp) {
  vec2 uv = (wp.xz + uSunDir.xz / max(uSunDir.y, 0.2) * 300.0 + uWind * uTime * 1.6) / 1500.0;
  float n = texture2D(uNoise, uv).r * 0.65 + texture2D(uNoise, uv * 2.7).g * 0.35;
  return 1.0 - uCloudShade * smoothstep(0.48, 0.66, n);
}
`;

type Shader = THREE.WebGLProgramParametersWithUniforms;
export interface PatchOptions {
  key: string;
  vertexPars?: string;
  /** Runs after `transformed` exists, before projection. */
  vertex?: string;
  /** Runs after the normal is computed in object space. */
  vertexNormal?: string;
  fragmentPars?: string;
  /** Edits `diffuseColor` before lighting. */
  color?: string;
  /** Edits `roughnessFactor` / `metalnessFactor`. */
  surface?: string;
  normal?: string;
  emissive?: string;
  /** Expression for the thermal camera, 0..1.4. */
  heat?: string;
  uniforms?: Record<string, THREE.IUniform>;
}

/** Every patched material, so the cascade shadow setup can wrap them. */
export const PATCHED = new Set<THREE.Material>();

/** Injects fog, cloud shadow, thermal output and a material's own code into a standard material. */
export function patch<T extends THREE.Material>(mat: T, o: PatchOptions): T {
  mat.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, G, o.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform vec2 uWind; varying vec3 vWp; varying vec3 vOp; varying vec3 vOn;\n${o.vertexPars ?? ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvOn = objectNormal;\n${o.vertexNormal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOp = position;\n${o.vertex ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvec4 wpp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwpp = instanceMatrix * wpp;\n#endif\nvWp = (modelMatrix * wpp).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_PARS}\nvarying vec3 vWp; varying vec3 vOp; varying vec3 vOn;\n${FOG_FN}\n${o.fragmentPars ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.color ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.surface ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nif (uLamps > 0.0) totalEmissiveRadiance += diffuseColor.rgb * lampLight(vWp) * 0.85;\n${o.emissive ?? ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nfloat cs = cloudShadow(vWp);\nreflectedLight.directDiffuse *= cs; reflectedLight.directSpecular *= cs;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\nif (uThermal > 0.5) { float heat = ${o.heat ?? '0.1'}; gl_FragColor.rgb = vec3(heat); }\ngl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWp, cameraPosition);`);
  };
  mat.customProgramCacheKey = () => o.key;
  PATCHED.add(mat);
  return mat;
}

/** Tileable RGBA noise: R low fbm, G mid fbm, B fine grain, A ridged. */
export function makeNoiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const lattice = (seed: number, period: number): Float32Array => {
    const a = new Float32Array(period * period);
    let s = seed;
    for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; a[i] = (s >>> 8) / 16777216; }
    return a;
  };
  const layer = (seed: number, base: number, oct: number, ridged: boolean): Float32Array => {
    const out = new Float32Array(size * size);
    let amp = 0.5, total = 0;
    for (let o = 0, per = base; o < oct; o++, per *= 2) {
      const l = lattice(seed + o * 7919, per);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const fx = (x / size) * per, fy = (y / size) * per, ix = Math.floor(fx), iy = Math.floor(fy);
        let u = fx - ix, v = fy - iy;
        u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const g = (i: number, j: number): number => l[(j % per) * per + (i % per)]!;
        let n = (g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v;
        if (ridged) n = 1 - Math.abs(n * 2 - 1);
        out[y * size + x]! += n * amp;
      }
      total += amp; amp *= 0.5;
    }
    for (let i = 0; i < out.length; i++) out[i]! /= total;
    return out;
  };
  const chans = [layer(11, 4, 6, false), layer(23, 12, 4, false), layer(37, 64, 2, false), layer(51, 6, 5, true)];
  for (const c of chans) {
    let lo = 1, hi = 0;
    for (const v of c) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < c.length; i++) c[i] = (c[i]! - lo) / (hi - lo);
  }
  for (let i = 0; i < size * size; i++) for (let k = 0; k < 4; k++) data[i * 4 + k] = chans[k]![i]! * 255;
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
