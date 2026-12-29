import * as THREE from 'three';
import type { Lighting } from '../config/lighting';
import { COMMON_PARS, G } from './shaderCommon';

/** Analytic sky: horizon scattering, sun disc, drifting cloud layer, stars. */
export class Sky {
  readonly mesh: THREE.Mesh;
  readonly u = {
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
    uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() },
    uClouds: { value: 0.5 }, uStars: { value: 0 }, uStorm: { value: 0 }, uDisc: { value: 1 },
  };
  constructor() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { ...G, ...this.u },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: /* glsl */ `
        ${COMMON_PARS}
        uniform vec3 uZenith, uHorizon, uGlow, uCloudLit, uCloudDark; uniform float uClouds, uStars, uStorm, uDisc; varying vec3 vDir;
        float h31(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        void main(){
          vec3 d = normalize(vDir); float y = max(d.y, 0.0), s = max(dot(d, uSunDir), 0.0);
          if (uThermal > 0.5) { gl_FragColor = vec4(vec3(0.03 + 0.05 * exp(-y * 5.0)), 1.0); return; }
          vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-y * 3.4));
          c = mix(c, uGlow, (pow(s, 7.0) * 0.55 + pow(s, 2.0) * 0.18) * exp(-y * 1.9));
          c += uGlow * pow(s, 90.0) * 0.55;
          if (uStars > 0.01) {
            vec3 q = d * 190.0; float st = h31(floor(q)); vec3 f = fract(q) - 0.5;
            c += vec3(0.85, 0.92, 1.0) * smoothstep(0.9965, 1.0, st) * smoothstep(0.45, 0.0, length(f)) * uStars * 2.2 * smoothstep(0.02, 0.3, d.y);
            float band = texture2D(uNoise, d.xz * 0.8 + 0.2).r; c += vec3(0.05, 0.06, 0.09) * uStars * smoothstep(0.35, 0.8, band) * exp(-abs(dot(d, normalize(vec3(0.6, 0.35, -0.7)))) * 5.0);
          }
          vec2 uv = d.xz / (d.y + 0.16) * 0.105 + uWind * uTime * 0.00022;
          float n = texture2D(uNoise, uv).r * 0.55 + texture2D(uNoise, uv * 2.6 + 0.3).g * 0.28 + texture2D(uNoise, uv * 7.0).b * 0.09 + texture2D(uNoise, uv * 1.3 + 0.7).a * 0.16;
          float cov = smoothstep(0.78 - uClouds * 0.42, 1.0 - uClouds * 0.32, n);
          float n2 = texture2D(uNoise, uv + uSunDir.xz * 0.018).r * 0.55 + texture2D(uNoise, (uv + uSunDir.xz * 0.018) * 2.6 + 0.3).g * 0.28 + 0.12;
          float lit = clamp(0.62 + (n - n2) * 3.4, 0.0, 1.0);
          vec3 cc = mix(uCloudDark, uCloudLit, lit) + uGlow * pow(s, 8.0) * 0.5 * (1.0 - cov * 0.6);
          c = mix(c, cc, cov * 0.88 * smoothstep(0.015, 0.2, d.y));
          c += uSunColor * smoothstep(0.99955, 0.9998, s) * uDisc * (1.0 - cov * 0.9) * (1.0 - uStorm);
          float low = exp(-max(d.y + 0.01, 0.0) * mix(14.0, 2.6, uStorm));
          c = mix(c, mix(uFogColor, uFogGlow, pow(s, 5.0) * 0.85 + pow(s, 1.5) * 0.15), low);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -100; this.mesh.matrixAutoUpdate = false;
  }
  apply(l: Lighting, storm: number): void {
    const u = this.u;
    u.uZenith.value.set(l.zenith); u.uHorizon.value.set(l.horizon); u.uGlow.value.set(l.glow);
    u.uCloudLit.value.set(l.cloudLit); u.uCloudDark.value.set(l.cloudDark);
    u.uClouds.value = l.clouds; u.uStars.value = l.stars; u.uStorm.value = storm; u.uDisc.value = l.stars > 0.5 ? 1.6 : 9;
  }
}
