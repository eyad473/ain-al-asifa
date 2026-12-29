import * as THREE from 'three';
import { COMMON_PARS, FOG_FN, G } from '../render/shaderCommon';

/** What a particle looks like; the number is read by the shader. */
export const PT = { smoke: 0, fire: 1, glow: 2, dust: 3, ring: 4, streak: 5, flash: 6 } as const;
export type ParticleType = (typeof PT)[keyof typeof PT];
const BUCKETS = 192;

/** One draw call for every sprite in the game: premultiplied blending mixes glowing and opaque sprites in depth order. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private readonly p: Float32Array; private readonly v: Float32Array;
  private readonly life: Float32Array; private readonly age: Float32Array;
  private readonly s0: Float32Array; private readonly s1: Float32Array;
  private readonly drag: Float32Array; private readonly lift: Float32Array; private readonly wind: Float32Array;
  private readonly col: Float32Array; private readonly alpha: Float32Array;
  private readonly rot: Float32Array; private readonly spin: Float32Array; private readonly type: Uint8Array; private readonly seed: Float32Array;
  private readonly bucket: Uint8Array; private readonly count = new Uint32Array(BUCKETS + 1); private readonly order: Uint32Array;
  private readonly aPos: THREE.InstancedBufferAttribute; private readonly aVel: THREE.InstancedBufferAttribute;
  private readonly aCol: THREE.InstancedBufferAttribute; private readonly aMisc: THREE.InstancedBufferAttribute;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private cursor = 0;
  live = 0;

  constructor(readonly max: number, mapHalf: number) {
    const f = (n: number): Float32Array => new Float32Array(max * n);
    this.p = f(3); this.v = f(3); this.life = f(1); this.age = f(1); this.s0 = f(1); this.s1 = f(1); this.drag = f(1); this.lift = f(1); this.wind = f(1);
    this.col = f(3); this.alpha = f(1); this.rot = f(1); this.spin = f(1); this.type = new Uint8Array(max); this.seed = f(1);
    this.bucket = new Uint8Array(max); this.order = new Uint32Array(max);
    const at = (name: string): THREE.InstancedBufferAttribute => { const a = new THREE.InstancedBufferAttribute(f(4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(name, a); return a; };
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.aPos = at('aPos'); this.aVel = at('aVel'); this.aCol = at('aCol'); this.aMisc = at('aMisc');
    this.mesh = new THREE.Mesh(this.geo, this.material(mapHalf));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.matrixAutoUpdate = false;
  }
  private material(half: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      uniforms: { ...G, uAmbient: { value: new THREE.Color(0.5, 0.5, 0.5) } },
      vertexShader: /* glsl */ `
        attribute vec4 aPos, aVel, aCol, aMisc; varying vec2 vUv; varying vec4 vCol; varying vec4 vMisc; varying vec3 vWp;
        void main(){
          vUv = position.xy; vCol = aCol; vMisc = aMisc;
          vec3 wp = aPos.xyz; float sz = aPos.w; vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          if (aMisc.y > 3.5 && aMisc.y < 4.5) wp += vec3(position.x, 0.0, position.y) * sz;
          else if (aMisc.y > 4.5 && aMisc.y < 5.5) {
            vec3 d = normalize(aVel.xyz), toC = normalize(cameraPosition - wp), side = normalize(cross(d, toC));
            float w = max(sz, length(cameraPosition - wp) * 0.0011);
            wp += d * position.y * aVel.w + side * position.x * w;
          } else {
            float c = cos(aMisc.x), s = sin(aMisc.x); vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
            wp += (right * q.x + up * q.y) * sz;
          }
          vWp = wp; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${COMMON_PARS}
        uniform sampler2D uHeightMap; uniform vec3 uAmbient; varying vec2 vUv; varying vec4 vCol; varying vec4 vMisc; varying vec3 vWp;
        ${FOG_FN}
        vec3 heatRamp(float t){ return mix(mix(vec3(0.10, 0.012, 0.004), vec3(1.5, 0.22, 0.03), smoothstep(0.0, 0.35, t)), mix(vec3(3.6, 1.35, 0.25), vec3(5.6, 3.3, 1.3), smoothstep(0.7, 1.05, t)), smoothstep(0.3, 0.72, t)); }
        void main(){
          float ty = floor(vMisc.y + 0.5), r = length(vUv), age = vMisc.z, seed = vMisc.w; if (r > 1.0 && ty != 5.0) discard;
          float a = vCol.a; vec3 col = vCol.rgb; float glow = 0.0, heat = 0.12;
          vec2 nuv = vUv * 0.23 + seed;
          if (ty < 0.5 || ty == 3.0) {
            float n = texture2D(uNoise, nuv + vec2(0.0, -age * 0.12)).r * 0.6 + texture2D(uNoise, nuv * 2.7 + age * 0.05).g * 0.4;
            float body = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.95);
            a *= body * (ty == 3.0 ? 0.75 : 1.0);
            vec3 nv = normalize(vec3(vUv + (vec2(n, texture2D(uNoise, nuv.yx + 0.4).r) - 0.5) * 1.6, 0.75));
            vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
            float lit = clamp(dot(nv, sunV) * 0.6 + 0.4, 0.0, 1.0), back = pow(max(-sunV.z, 0.0), 3.0) * (1.0 - body) * 0.8;
            col *= uAmbient * 0.9 + uSunColor * (lit * 0.42 + back * 0.35);
            col *= 0.72 + 0.5 * n; heat = 0.2; if (uThermal > 0.5) a *= ty == 3.0 ? 0.12 : 0.4;
          } else if (ty < 1.5) {
            float n = texture2D(uNoise, nuv * 1.4 + vec2(0.0, -age * 0.35)).r * 0.55 + texture2D(uNoise, nuv * 4.0 + vec2(age * 0.2, -age * 0.6)).a * 0.45;
            float t = (1.0 - age) * 1.18 - r * 0.62 + (n - 0.5) * 1.15;
            float edge = smoothstep(0.02, 0.3, t) * smoothstep(1.0, 0.62, r + (n - 0.5) * 0.7); vec3 fire = heatRamp(clamp(t, 0.0, 1.0));
            col = fire * col; a *= edge; glow = clamp(t * 1.5, 0.0, 1.0); heat = 0.35 + t;
          } else if (ty < 2.5) { float k = 1.0 - r; a *= k * k; glow = 1.0; heat = 1.2; }
          else if (ty < 4.5) {
            float n = texture2D(uNoise, vec2(atan(vUv.y, vUv.x) * 0.8, seed)).g;
            a *= smoothstep(0.55 - n * 0.2, 0.88, r) * smoothstep(1.0, 0.9, r); col *= uAmbient + uSunColor * 0.35; heat = 0.18; if (uThermal > 0.5) a *= 0.3;
          } else if (ty < 5.5) { float x = 1.0 - abs(vUv.x), y = 1.0 - abs(vUv.y); a *= x * x * smoothstep(0.0, 0.35, y); glow = 1.0; heat = 1.3; }
          else {
            float an = atan(vUv.y, vUv.x), sp = pow(abs(cos(an * 2.5 + seed * 20.0)), 7.0);
            a *= max(smoothstep(0.55, 0.0, r), sp * smoothstep(1.0, 0.0, r) * 0.9); glow = 1.0; heat = 1.3;
          }
          if (glow < 0.99) {
            // Fade where the sprite meets the ground instead of cutting a hard line through it.
            vec2 huv = (vWp.xz + ${half.toFixed(1)} + 1.5) / ${(half * 2 + 3).toFixed(1)}; float gh = texture2D(uHeightMap, huv).r;
            if (ty != 4.0) a *= smoothstep(-0.2, 1.6, vWp.y - gh);
          }
          a *= smoothstep(0.6, 3.0, length(vWp - cameraPosition));
          if (a < 0.004) discard;
          if (uThermal > 0.5) col = vec3(min(heat, 1.3));
          float f = fogAmount(vWp, cameraPosition);
          col = mix(applyFog(col, vWp, cameraPosition), col * (1.0 - f), glow);
          gl_FragColor = vec4(col * a, a * (1.0 - glow));
        }`,
    });
  }
  setAmbient(c: THREE.Color): void { ((this.mesh.material as THREE.ShaderMaterial).uniforms.uAmbient!.value as THREE.Color).copy(c); }

  /** Colours above 1 feed the bloom. Positive `lift` rises, negative falls. */
  spawn(type: ParticleType, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, r: number, g: number, b: number, a: number, drag = 1, lift = 0, wind = 0.5): void {
    const i = this.cursor; this.cursor = (i + 1) % this.max;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.s0[i] = s0; this.s1[i] = s1; this.drag[i] = drag; this.lift[i] = lift; this.wind[i] = wind;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b; this.alpha[i] = a;
    this.rot[i] = Math.random() * 6.283; this.spin[i] = (Math.random() - 0.5) * 0.9; this.type[i] = type; this.seed[i] = Math.random();
  }
  clear(): void { this.life.fill(0); this.age.fill(1); }

  update(dt: number, cam: THREE.Camera, windX: number, windZ: number): void {
    const { p, v, count, order, bucket } = this, e = cam.matrixWorldInverse.elements;
    count.fill(0);
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.age[i]! >= this.life[i]!) continue;
      this.age[i]! += dt;
      if (this.age[i]! >= this.life[i]!) continue;
      const k = i * 3, dr = Math.exp(-this.drag[i]! * dt), w = this.wind[i]!, wk = (1 - dr) * w;
      v[k] = v[k]! * dr + windX * wk; v[k + 1] = v[k + 1]! * dr + this.lift[i]! * dt; v[k + 2] = v[k + 2]! * dr + windZ * wk;
      p[k]! += v[k]! * dt; p[k + 1]! += v[k + 1]! * dt; p[k + 2]! += v[k + 2]! * dt;
      const d = -(e[2]! * p[k]! + e[6]! * p[k + 1]! + e[10]! * p[k + 2]! + e[14]!);
      if (d < -10) { bucket[i] = 255; continue; }
      const b = Math.max(0, Math.min(BUCKETS - 1, BUCKETS - 1 - Math.floor(Math.sqrt(Math.max(0, d) / 900) * BUCKETS)));
      bucket[i] = b; count[b + 1]!++; n++;
    }
    for (let b = 0; b < BUCKETS; b++) count[b + 1]! += count[b]!;
    for (let i = 0; i < this.max; i++) if (this.age[i]! < this.life[i]! && bucket[i] !== 255) order[count[bucket[i]!]!++] = i;
    this.live = n;
    this.write(n);
  }
  private write(n: number): void {
    const P = this.aPos.array as Float32Array, V = this.aVel.array as Float32Array, C = this.aCol.array as Float32Array, M = this.aMisc.array as Float32Array;
    for (let j = 0; j < n; j++) {
      const i = this.order[j]!, k = i * 3, o = j * 4, t = this.age[i]! / this.life[i]!, ty = this.type[i]!, grow = 1 - (1 - t) * (1 - t);
      P[o] = this.p[k]!; P[o + 1] = this.p[k + 1]!; P[o + 2] = this.p[k + 2]!; P[o + 3] = this.s0[i]! + (this.s1[i]! - this.s0[i]!) * grow;
      V[o] = this.v[k]!; V[o + 1] = this.v[k + 1]!; V[o + 2] = this.v[k + 2]!; V[o + 3] = ty === PT.streak ? this.s1[i]! : 0;
      if (ty === PT.streak) P[o + 3] = this.s0[i]!;
      const fade = ty === PT.fire ? 1 : ty === PT.smoke || ty === PT.dust ? Math.min(1, t * 9) * (1 - t) ** 1.25 : 1 - t * t;
      C[o] = this.col[k]!; C[o + 1] = this.col[k + 1]!; C[o + 2] = this.col[k + 2]!; C[o + 3] = this.alpha[i]! * fade;
      M[o] = this.rot[i]! + this.spin[i]! * this.age[i]!; M[o + 1] = ty; M[o + 2] = t; M[o + 3] = this.seed[i]!;
    }
    for (const a of [this.aPos, this.aVel, this.aCol, this.aMisc]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
  }
}
