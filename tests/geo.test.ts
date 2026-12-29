import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Geo } from '../src/models/geo';

/** Every triangle must wind outward and carry an outward normal, or parts vanish when seen from outside. */
function badFaces(g: THREE.BufferGeometry): string {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  g.computeBoundingBox();
  const mid = g.boundingBox!.getCenter(new THREE.Vector3());
  let wind = 0, out = 0;
  const v = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i);
  for (let i = 0; i < p.count; i += 3) {
    const a = v(i), b = v(i + 1), c = v(i + 2), f = b.clone().sub(a).cross(c.clone().sub(a));
    if (f.length() < 1e-9) continue;
    f.normalize();
    if (f.dot(new THREE.Vector3().fromBufferAttribute(n, i)) < 0.2) wind++;
    if (f.dot(a.add(b).add(c).divideScalar(3).sub(mid)) < -1e-6) out++;
  }
  return `${wind}/${out}/${p.count / 3}`;
}
describe('geometry primitives', () => {
  const shapes: Record<string, (g: Geo) => Geo> = {
    box: (g) => g.box(2, 1, 3, { ry: 0.5, x: 2 }, { bevel: 0.1 }, 0.2, 0.3),
    prism: (g) => g.prism([[-2, 0], [-2.5, 0.6], [-1, 1], [2, 1], [2, 0]], 2, {}, { bevel: 0.1 }),
    cyl: (g) => g.cyl(1, 0.5, 2, 12, { rx: 0.4 }),
    tube: (g) => g.tube(0.2, 0.2, 3, 8),
    axle: (g) => g.axle(0.5, 0.3, 10),
    sphere: (g) => g.sphere(1, {}, {}, 0.5),
  };
  for (const [name, f] of Object.entries(shapes)) for (const hi of [true, false]) {
    it(`${name} ${hi ? 'near' : 'far'}`, () => { expect(badFaces(f(new Geo(hi)).build())).toMatch(/^0\/0\//); });
  }
});
