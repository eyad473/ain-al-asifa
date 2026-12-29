// Measures draw calls and triangles over whole missions, and real frame times. Usage: node scripts/perf.mjs <low|medium|high> <WxH> <ids,...> [seconds of live timing]
import { createRequire } from 'node:module';
let pw; try { pw = await import('@playwright/test'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const [,, q, size, ids, live = '0'] = process.argv, [w, h] = size.split('x').map(Number);
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const p = await b.newPage({ viewport: { width: w, height: h } });
await p.goto(process.env.URL ?? 'http://localhost:5199/'); await p.waitForFunction(() => document.documentElement.dataset.ready === '1' && !document.getElementById('splash'));
await p.evaluate((v) => { const s = dev.app.store.data.settings; s.quality = v; dev.app.applySettings(); dev.hold(); dev.unlockAll(); dev.app.input.keys.lock = () => undefined; dev.app.pause = () => undefined; }, q);
for (const id of ids.split(',')) {
  const r = await p.evaluate((m) => { dev.start(m); dev.bot(); let calls = 0, tris = 0, n = 0, sc = 0, st = 0; for (let i = 0; i < 26 && dev.app.session.run.outcome === 'running'; i++) { for (let k = 0; k < 50 && dev.app.session.run.outcome === 'running'; k++) { dev.app.session.skip(0.1); dev.app.session.sim.events.drain((e) => dev.app.stage.effects.handle(e, dev.app.session.sim)); } dev.app.frame(1 / 60); const s = dev.app.stage.stats; calls = Math.max(calls, s.calls); tris = Math.max(tris, s.tris); sc += s.calls; st += s.tris; n++; } return { maxCalls: calls, avgCalls: Math.round(sc / n), maxTris: tris, avgTris: Math.round(st / n), samples: n }; }, id);
  console.log(q, id, JSON.stringify(r));
}
if (Number(live)) {
  await p.evaluate(() => { dev.start('convoy'); dev.bot(); dev.app.frameTimes.length = 0; dev.hold(false); }); await p.waitForTimeout(Number(live) * 1000);
  console.log(q, 'live (software GL, not a real device)', JSON.stringify(await p.evaluate(() => { const f = dev.app.frameTimes.slice(5).sort((a, b) => a - b), n = f.length; return { frames: n, meanMs: +(1000 * f.reduce((a, v) => a + v, 0) / n).toFixed(1), worst1pctMs: +(1000 * f[Math.floor(n * 0.99)]).toFixed(1), dials: dev.app.governor.dials }; })));
  // Script cost alone: simulation, animation, culling and command submission, without waiting for pixels.
  await p.evaluate(() => { dev.hold(); dev.start('convoy'); dev.bot(); }); console.log(q, 'cpu', JSON.stringify(await p.evaluate(() => { const s = dev.app.session, t = []; for (let i = 0; i < 3600; i++) { const a = performance.now(); s.pilot(1 / 60); s.sim.step(1 / 60); s.run.step(1 / 60); t.push(performance.now() - a); s.sim.events.clear(); } t.sort((x, y) => x - y); return { simStepMeanMs: +(t.reduce((x, y) => x + y, 0) / t.length).toFixed(3), simStepWorst1pctMs: +t[Math.floor(t.length * 0.99)].toFixed(3) }; })));
}
await b.close();
