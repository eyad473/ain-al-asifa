import * as THREE from 'three';
import { patch } from '../render/shaderCommon';

/** One material for every manufactured object. Instance attribute iState: char, heat, track scroll, tint/flash. */
export function makeHardMaterial(): THREE.MeshStandardMaterial {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.12 }), {
    key: 'hard',
    vertexPars: 'attribute vec4 aSurf; attribute vec4 iState; varying vec4 vSurf; varying vec4 vState;',
    vertex: /* glsl */ `
      vSurf = aSurf; vState = iState;
      if (aSurf.w >= 2.0) {
        float f = aSurf.w - 2.0; vec3 ip = vec3(instanceMatrix[3]);
        float ph = uTime * (2.2 + length(uWind) * 0.35) + position.x * 0.9 + position.z * 1.1 + ip.x;
        transformed += normal * f * (sin(ph) * 0.6 + sin(ph * 2.3 + position.y * 2.0) * 0.4) * (0.25 + length(uWind) * 0.06);
      }`,
    fragmentPars: 'varying vec4 vSurf; varying vec4 vState; vec2 suv; vec4 hN1; float hWear; float hChar;',
    color: /* glsl */ `
      vec3 an = abs(vOn);
      suv = an.y > 0.6 ? vOp.xz : an.x > 0.6 ? vOp.zy : vOp.xy;
      vec4 nL = texture2D(uNoise, suv / 5.2 + vState.w * 0.37);
      hN1 = texture2D(uNoise, suv / 1.15 + 0.21);
      vec3 col = diffuseColor.rgb;
      if (vSurf.x > 0.01) {
        float cam = nL.r * 0.75 + nL.g * 0.25;
        vec3 brown = col * vec3(0.52, 0.45, 0.40), pale = min(col * vec3(1.32, 1.26, 1.16), vec3(0.85));
        vec3 camo = mix(col, brown, smoothstep(0.55, 0.585, cam));
        camo = mix(camo, pale, smoothstep(0.40, 0.375, cam));
        col = mix(col, camo, vSurf.x);
      }
      if (vSurf.w <= -1.0) {
        // Track links scroll with distance travelled.
        float s = fract((-vSurf.w - 1.0) * 5.5 + vState.z * 5.5);
        float link = smoothstep(0.02, 0.12, s) * smoothstep(0.98, 0.72, s);
        col = mix(vec3(0.035, 0.03, 0.026), vec3(0.20, 0.165, 0.125), link * (0.55 + 0.45 * hN1.g));
      }
      // Grime streaks, dust that settles low and on top faces, worn bevels.
      col *= 0.80 + 0.30 * hN1.g;
      col *= 1.0 - 0.28 * smoothstep(0.55, 0.9, texture2D(uNoise, vec2(suv.x / 1.3, suv.y / 7.0)).a) * (1.0 - an.y);
      float dust = clamp(smoothstep(1.7, 0.1, vOp.y) * 0.62 + max(vOn.y, 0.0) * 0.25, 0.0, 0.8) * (0.45 + 0.8 * nL.g);
      if (vSurf.w < 2.0) col = mix(col, vec3(0.60, 0.46, 0.31), dust * 0.75);
      hWear = vSurf.y * smoothstep(0.42, 0.75, hN1.r + hN1.b * 0.25);
      col = mix(col, vec3(0.42, 0.39, 0.35), hWear * 0.7);
      // Soot around hot parts, then full charring for wrecks.
      col *= 1.0 - 0.55 * vSurf.z * smoothstep(0.3, 0.8, hN1.g + 0.2) * (1.0 - step(2.0, vSurf.w));
      hChar = clamp(vState.x * 1.5 - (1.0 - vState.x) * nL.g * 0.9, 0.0, 1.0);
      col = mix(col, mix(vec3(0.022, 0.019, 0.017), vec3(0.13, 0.105, 0.09), smoothstep(0.55, 0.85, hN1.r)), hChar);
      diffuseColor.rgb = col;`,
    surface: 'metalnessFactor = mix(metalnessFactor, 0.75, hWear); roughnessFactor = mix(roughnessFactor, 0.42, hWear); if (vSurf.w >= 2.0) { roughnessFactor = 0.95; metalnessFactor = 0.0; } roughnessFactor = mix(roughnessFactor, 0.95, hChar);',
    emissive: /* glsl */ `
      if (vSurf.w > 0.0 && vSurf.w < 1.5) totalEmissiveRadiance += vColor.rgb * vSurf.w * (0.35 + uLamps * 5.0) * (1.0 - hChar);
      float em = texture2D(uNoise, suv / 0.62 + 0.4).a * 0.6 + hN1.r * 0.4 + 0.05 * sin(uTime * 3.0 + vOp.x * 4.0);
      float ember = hChar * vState.y * vState.y * smoothstep(0.70, 0.90, em);
      totalEmissiveRadiance += vec3(1.9, 0.34, 0.04) * ember;`,
    heat: '(0.12 + 0.07 * hN1.g + vSurf.z * vState.y * 1.05 + (vSurf.w > 0.0 && vSurf.w < 1.5 ? 0.25 * uLamps : 0.0) + vState.y * 0.13) * (0.75 + 0.35 * max(dot(normal, vec3(0.0, 0.3, 1.0)), 0.0))',
  });
}
