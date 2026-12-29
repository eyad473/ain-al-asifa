import * as THREE from 'three';

/** Per-frame instanced batch with a near and a far geometry. Matrices are rewritten each frame. */
export class InstancePool {
  /** Circle the shadow map covers this frame. Batches wholly outside it skip the shadow pass. */
  static readonly shade = { x: 0, z: 0, r2: Infinity };
  private readonly near: THREE.InstancedMesh;
  private readonly far: THREE.InstancedMesh | null;
  private readonly nearState: THREE.InstancedBufferAttribute;
  private readonly farState: THREE.InstancedBufferAttribute | null = null;
  private nNear = 0; private nFar = 0; private castNear = false; private castFar = false;

  constructor(scene: THREE.Object3D, geo: THREE.BufferGeometry, low: THREE.BufferGeometry | null, mat: THREE.Material, readonly max: number, private readonly cast = true) {
    const mk = (g: THREE.BufferGeometry): [THREE.InstancedMesh, THREE.InstancedBufferAttribute] => {
      const inst = g.clone(), st = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
      st.setUsage(THREE.DynamicDrawUsage);
      inst.setAttribute('iState', st);
      const m = new THREE.InstancedMesh(inst, mat, max);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.visible = false; m.matrixAutoUpdate = false;
      scene.add(m);
      return [m, st];
    };
    [this.near, this.nearState] = mk(geo);
    if (low) { const [m, s] = mk(low); this.far = m; this.farState = s; } else this.far = null;
  }
  begin(): void { this.nNear = 0; this.nFar = 0; this.castNear = this.castFar = false; }
  add(m: THREE.Matrix4, char: number, heat: number, scroll: number, tint: number, far = false): void {
    const useFar = far && this.far !== null, i = useFar ? this.nFar : this.nNear;
    if (i >= this.max) return;
    const mesh = useFar ? this.far! : this.near, st = (useFar ? this.farState! : this.nearState).array as Float32Array;
    m.toArray(mesh.instanceMatrix.array as unknown as number[], i * 16);
    st[i * 4] = char; st[i * 4 + 1] = heat; st[i * 4 + 2] = scroll; st[i * 4 + 3] = tint;
    if (useFar) this.nFar++; else this.nNear++;
    const c = InstancePool.shade, dx = m.elements[12]! - c.x, dz = m.elements[14]! - c.z;
    if (dx * dx + dz * dz < c.r2) { if (useFar) this.castFar = true; else this.castNear = true; }
  }
  end(): void {
    this.near.castShadow = this.cast && this.castNear; this.flush(this.near, this.nearState, this.nNear);
    if (this.far) { this.far.castShadow = this.cast && this.castFar; this.flush(this.far, this.farState!, this.nFar); }
  }
  private flush(m: THREE.InstancedMesh, s: THREE.InstancedBufferAttribute, n: number): void {
    m.count = n; m.visible = n > 0;
    if (!n) return;
    m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true;
    s.clearUpdateRanges(); s.addUpdateRange(0, n * 4); s.needsUpdate = true;
  }
}
