import { describe, expect, it } from 'vitest';
import { ROADS, SITES } from '../src/config/worldmap';
import { World } from '../src/world/world';

const t0 = performance.now();
const world = new World();
const buildMs = performance.now() - t0;

describe('world', () => {
  it('builds finite terrain deterministically', () => {
    expect(world.terrain.height.every(Number.isFinite)).toBe(true);
    const again = new World();
    expect(again.terrain.height[5000]).toBe(world.terrain.height[5000]);
    expect(again.props.length).toBe(world.props.length);
    console.log('world build ms', buildMs.toFixed(0), 'props', world.props.length);
  });
  it('keeps roads drivable end to end', () => {
    const out = new Float32Array(256);
    for (const [name, path] of Object.entries(ROADS)) {
      const a = path[0]!, b = path[path.length - 1]!;
      expect(world.nav.path(a[0], a[1], b[0], b[1], out), name).toBeGreaterThan(0);
    }
  });
  it('connects every site to the base', () => {
    const out = new Float32Array(256);
    for (const [name, s] of Object.entries(SITES)) expect(world.nav.path(s.x, s.z, 262, -170, out), name).toBeGreaterThan(0);
  });
  it('blocks sight through hills and buildings but not open air', () => {
    expect(world.clearLine(0, 200, 0, 100, 200, 100)).toBe(true);
    expect(world.clearLine(200, world.ground(200, -340) + 2, -400, 200, world.ground(200, -340) + 2, -330)).toBe(false);
  });
  it('pushes a sphere out of walls', () => {
    const h = world.props.find((p) => p.kind === 'hangar')!;
    const p = { x: h.x + h.hx - 0.5, y: h.y + 2, z: h.z }, n = { x: 0, y: 0, z: 0 };
    expect(world.pushOut(p, 0.8, n)).toBeGreaterThan(0);
    expect(p.x).toBeGreaterThan(h.x + h.hx);
  });
});
