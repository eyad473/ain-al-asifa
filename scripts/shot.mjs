// Dev helper: node scripts/shot.mjs <w>x<h>[t] name1 'js1' name2 'js2' ... ("t" emulates touch). Each js runs in the page, then a frame is saved.
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [,, size, ...rest] = process.argv, touch = size.endsWith('t'), [w, h] = size.replace('t', '').split('x').map(Number);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
const p = await c.newPage();
p.on('console', (m) => { if (m.type() !== 'debug' && !/ReadPixels|\[vite\]/.test(m.text())) console.log(m.type(), m.text().slice(0, 1500)); });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message, e.stack?.slice(0, 600)));
const t = Date.now();
await p.goto(process.env.URL ?? 'http://localhost:5199/');
await p.waitForFunction(() => document.documentElement.dataset.ready === '1' && !document.getElementById('splash'), null, { timeout: 60000 }).catch(() => console.log('not ready'));
await p.evaluate(`dev.app.store.data.settings.quality='${process.env.Q ?? 'high'}';dev.app.applySettings();dev.hold()`);
for (let i = 0; i < rest.length; i += 2) {
  console.log(rest[i], JSON.stringify(await p.evaluate(rest[i + 1])), Date.now() - t);
  await p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => 0)))); await p.waitForTimeout(150);
  await p.screenshot({ path: `shots/${rest[i]}.png`, timeout: 120000 });
}
await b.close();
