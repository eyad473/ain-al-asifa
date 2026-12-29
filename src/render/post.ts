import * as THREE from 'three';
import { COMMON_PARS, G } from './shaderCommon';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 5;

/** HDR scene target, small bloom pyramid, then a single composite with tone mapping and all lens effects. */
export class Post {
  readonly scene: THREE.WebGLRenderTarget;
  private readonly chain: THREE.WebGLRenderTarget[] = [];
  private readonly quad: THREE.Mesh;
  private readonly qScene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly down: THREE.ShaderMaterial; private readonly up: THREE.ShaderMaterial;
  readonly out: THREE.ShaderMaterial;

  constructor(msaa: number, private readonly bloom: boolean) {
    const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;
    this.scene = new THREE.WebGLRenderTarget(4, 4, { ...opt, samples: msaa, depthBuffer: true });
    for (let i = 0; i < LEVELS; i++) this.chain.push(new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false }));
    const mk = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.down = mk(/* glsl */ `
      varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst;
      vec3 s(vec2 o){ vec3 c = min(texture2D(tSrc, vUv + o * uTexel).rgb, vec3(14.0)); return c; }
      void main(){
        vec3 c = s(vec2(0.0)) * 0.25 + (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))) * 0.125 + (s(vec2(2.0, 0.0)) + s(vec2(-2.0, 0.0)) + s(vec2(0.0, 2.0)) + s(vec2(0.0, -2.0))) * 0.0625;
        if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.0, 2.4, l); }
        gl_FragColor = vec4(c, 1.0);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = mk(/* glsl */ `
      varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain;
      void main(){ vec3 c = vec3(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { float w = (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0); c += texture2D(tSrc, vUv + vec2(float(i), float(j)) * uTexel * 1.4).rgb * w; } gl_FragColor = vec4(c / 16.0 * uGain, 1.0); }`,
    { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } });
    this.up.blending = THREE.CustomBlending; this.up.blendSrc = this.up.blendDst = THREE.OneFactor; this.up.transparent = true;
    this.out = mk(/* glsl */ `
      ${COMMON_PARS}
      varying vec2 vUv; uniform sampler2D tScene, tBloom; uniform float uExposure, uBloom, uVignette, uGrain, uLens, uStatic, uFlash, uHurt, uAspect, uDark; uniform vec2 uRes;
      vec3 aces(vec3 x){ const mat3 A = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777); const mat3 B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
        x = A * x; x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081); return clamp(B * x, 0.0, 1.0); }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 3.1) * 43758.5453); }
      vec3 iron(float t){ t = clamp(t, 0.0, 1.0); return mix(mix(vec3(0.015, 0.013, 0.016), vec3(0.27, 0.235, 0.215), smoothstep(0.0, 0.32, t)), mix(vec3(0.95, 0.62, 0.30), vec3(1.0, 0.97, 0.90), smoothstep(0.62, 1.0, t)), smoothstep(0.30, 0.68, t)); }
      void main(){
        vec2 uv = vUv, c = uv - 0.5; float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0));
        // Lens curvature, zoomed so the corners never sample outside the frame.
        uv = 0.5 + c * (1.0 + uLens * (r2 - 0.25 * (uAspect * uAspect + 1.0)));
        if (uStatic > 0.001) {
          float band = step(0.985 - uStatic * 0.2, h(vec2(floor(uv.y * 46.0), floor(uTime * 17.0)))); uv.x += band * (h(vec2(floor(uv.y * 46.0), 3.0)) - 0.5) * 0.14 * uStatic;
          uv.y = fract(uv.y + step(0.96, h(vec2(floor(uTime * 9.0), 1.0))) * 0.05 * uStatic);
        }
        vec3 col = texture2D(tScene, uv).rgb;
        float ab = (uLens * 0.012 + uStatic * 0.006) * (0.2 + r2);
        if (ab > 0.0001) { col.r = texture2D(tScene, uv + c * ab).r; col.b = texture2D(tScene, uv - c * ab).b; }
        vec3 bl = texture2D(tBloom, uv).rgb;
        float g = h(floor(vUv * uRes * 0.75)) - 0.5;
        if (uThermal > 0.5) {
          float t = col.r + bl.r * 0.10; t += g * 0.045; col = iron(t);
          col *= 0.94 + 0.06 * sin(vUv.y * uRes.y * 1.6);
        } else {
          col = (col + bl * uBloom) * uExposure;
          col = aces(col * 1.15);
          float l = dot(col, vec3(0.2126, 0.7152, 0.0722)); col = mix(vec3(l), col, 1.16);
          // Grade: warm lights, faintly cool shadows.
          col += vec3(-0.008, 0.0, 0.014) * (1.0 - smoothstep(0.0, 0.35, l)) + vec3(0.012, 0.004, -0.012) * smoothstep(0.5, 1.0, l);
        }
        float vg = smoothstep(0.35, 1.25, sqrt(r2) * 1.35); col *= 1.0 - vg * uVignette;
        col = mix(col, vec3(0.62, 0.10, 0.03), uHurt * smoothstep(0.25, 0.95, sqrt(r2) * 1.25) * 0.6);
        col += (h(vUv * uRes) - 0.2) * uStatic * 0.32;
        col = mix(col, vec3(1.0, 0.93, 0.82), uFlash); col *= 1.0 - uDark;
        col = pow(max(col, 0.0), vec3(1.0 / 2.2));
        if (uThermal < 0.5) { col = mix(col, col * col * (3.0 - 2.0 * col), 0.32); col += g * uGrain; }
        gl_FragColor = vec4(col, 1.0);
      }`, { ...G, tScene: { value: this.scene.texture }, tBloom: { value: null }, uExposure: { value: 1 }, uBloom: { value: 0.5 }, uVignette: { value: 0.27 }, uGrain: { value: 0.022 }, uLens: { value: 0 }, uStatic: { value: 0 }, uFlash: { value: 0 }, uHurt: { value: 0 }, uDark: { value: 0 }, uAspect: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.out); this.quad.frustumCulled = false; this.qScene.add(this.quad);
  }
  setSize(w: number, h: number): void {
    this.scene.setSize(w, h);
    let bw = w, bh = h;
    for (const t of this.chain) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); t.setSize(bw, bh); }
    this.out.uniforms.uAspect!.value = w / h; (this.out.uniforms.uRes!.value as THREE.Vector2).set(w, h);
  }
  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null, clear: boolean): void {
    this.quad.material = m; r.setRenderTarget(target); if (clear) r.clear(true, false, false); r.render(this.qScene, this.cam);
  }
  render(r: THREE.WebGLRenderer): void {
    if (this.bloom) {
      let src: THREE.WebGLRenderTarget = this.scene;
      this.chain.forEach((t, i) => { this.down.uniforms.tSrc!.value = src.texture; (this.down.uniforms.uTexel!.value as THREE.Vector2).set(1 / src.width, 1 / src.height); this.down.uniforms.uFirst!.value = i === 0 ? 1 : 0; this.pass(r, this.down, t, true); src = t; });
      for (let i = LEVELS - 1; i > 0; i--) { const s = this.chain[i]!; this.up.uniforms.tSrc!.value = s.texture; (this.up.uniforms.uTexel!.value as THREE.Vector2).set(1 / s.width, 1 / s.height); this.up.uniforms.uGain!.value = 0.85; this.pass(r, this.up, this.chain[i - 1]!, false); }
    }
    this.out.uniforms.tBloom!.value = this.chain[0]!.texture;
    this.pass(r, this.out, null, true);
  }
  dispose(): void { this.scene.dispose(); for (const t of this.chain) t.dispose(); this.down.dispose(); this.up.dispose(); this.out.dispose(); this.quad.geometry.dispose(); }
}
