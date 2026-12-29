// Renders the app icons (a storm eye behind a drone silhouette) straight to PNG, no external assets.
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const png = (size, pixel) => {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const S = 3;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const acc = [0, 0, 0];
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const c = pixel(((x + (i + .5) / S) / size) * 2 - 1, ((y + (j + .5) / S) / size) * 2 - 1);
      for (let k = 0; k < 3; k++) acc[k] += c[k];
    }
    const o = y * (size * 4 + 1) + 1 + x * 4;
    for (let k = 0; k < 3; k++) raw[o + k] = Math.round(acc[k] / (S * S));
    raw[o + 3] = 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
const seg = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
};
const icon = (zoom) => (px, py) => {
  const x = px * zoom, y = py * zoom, r = Math.hypot(x, y), a = Math.atan2(y, x);
  let c = mix([232, 138, 58], [52, 30, 18], r * .92);
  const swirl = Math.sin(a * 3 + Math.log(r + .05) * 7);
  if (r > .3) c = mix(c, [214, 164, 104], Math.max(0, swirl) * .42 * Math.min(1, (r - .3) * 3) * Math.max(0, 1.25 - r));
  if (r < .34) c = mix([255, 226, 170], [244, 122, 32], r / .34);
  const dark = [30, 20, 14];
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    if (seg(x, y, 0, 0, sx * .4, sy * .34) < .036) c = dark;
    const rr = Math.hypot(x - sx * .42, y - sy * .36);
    if (rr < .17 && rr > .125) c = dark;
    if (rr < .045) c = dark;
  }
  if (Math.abs(x) < .11 && Math.abs(y) < .2 && Math.abs(x) + Math.abs(y) * .5 < .17) c = dark;
  if (Math.hypot(x, y + .06) < .045) c = [255, 120, 30];
  return c;
};
mkdirSync('public/icons', { recursive: true });
for (const s of [192, 512]) writeFileSync(`public/icons/icon-${s}.png`, png(s, icon(1)));
writeFileSync('public/icons/maskable-512.png', png(512, icon(1.32)));
writeFileSync('public/icons/apple-180.png', png(180, icon(1.1)));
