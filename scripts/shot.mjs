// Dev helper: node scripts/shot.mjs <query> <w>x<h> name1 'js1' name2 'js2' ... Each js runs in the page, then a frame is saved.
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [,, query, size, ...rest] = process.argv, [w, h] = size.split('x').map(Number);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
p.on('console', (m) => { if (m.type() !== 'debug' && !m.text().includes('ReadPixels')) console.log(m.type(), m.text().slice(0, 1500)); });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message, e.stack?.slice(0, 600)));
const t = Date.now();
await p.goto('http://localhost:5199/?' + query);
await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 }).catch(() => console.log('not ready'));
for (let i = 0; i < rest.length; i += 2) {
  console.log(rest[i], JSON.stringify(await p.evaluate(rest[i + 1])), Date.now() - t);
  await p.screenshot({ path: `shots/${rest[i]}.png`, timeout: 120000 });
}
await b.close();
