import { MAP } from '../config/worldmap';
import { clamp } from '../core/math';
import type { World } from '../world/world';

export const MAP_PX = 768;
/** Paints the survey map once: relief, contour lines, tracks and structures. Shared by the minimap and the campaign screen. */
export function paintMap(world: World): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = MAP_PX;
  const g = c.getContext('2d')!, img = g.createImageData(MAP_PX, MAP_PX), t = world.terrain, k = MAP.size / MAP_PX, H = new Float32Array(MAP_PX * MAP_PX);
  for (let j = 0; j < MAP_PX; j++) for (let i = 0; i < MAP_PX; i++) H[j * MAP_PX + i] = t.heightAt((i + 0.5) * k - MAP.half, (j + 0.5) * k - MAP.half);
  for (let j = 0; j < MAP_PX; j++) for (let i = 0; i < MAP_PX; i++) {
    const o = j * MAP_PX + i, h = H[o]!, r = H[j * MAP_PX + Math.min(MAP_PX - 1, i + 1)]!, d = H[Math.min(MAP_PX - 1, j + 1) * MAP_PX + i]!;
    const shade = clamp(0.5 + ((h - r) + (h - d)) * 0.13, 0.1, 1), low = clamp((h + 5) / 95, 0, 1);
    let R = 74 + low * 62, G = 54 + low * 42, B = 36 + low * 24; const s = 0.55 + shade * 0.8; R *= s; G *= s; B *= s;
    // A contour wherever a height band changes between neighbours; every fifth one is heavier.
    const band = Math.floor(h / 7), edge = band !== Math.floor(r / 7) || band !== Math.floor(d / 7);
    if (edge) { const a = band % 5 === 0 ? 0.55 : 0.26; R += (214 - R) * a; G += (180 - G) * a; B += (128 - B) * a; }
    img.data[o * 4] = R; img.data[o * 4 + 1] = G; img.data[o * 4 + 2] = B; img.data[o * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const at = (v: number): number => (v + MAP.half) / k;
  g.lineJoin = g.lineCap = 'round';
  for (const [w, col] of [[5, '#2a1c10'], [2.4, '#e2c894']] as const) for (const path of Object.values(t.roads)) { g.beginPath(); path.forEach(([x, z], i) => (i ? g.lineTo(at(x), at(z)) : g.moveTo(at(x), at(z)))); g.lineWidth = w; g.strokeStyle = col; g.stroke(); }
  g.fillStyle = '#efe0c2';
  for (const p of world.props) { g.save(); g.translate(at(p.x), at(p.z)); g.rotate(-p.yaw); const w = Math.max(1.6, (p.hx * 2) / k), h = Math.max(1.6, (p.hz * 2) / k); g.fillRect(-w / 2, -h / 2, w, h); g.restore(); }
  return c;
}
