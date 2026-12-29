// Ten simulated minutes of combat with a drawn frame every tenth of a second, watching memory; then start-up time of the shipped build.
import { chromium } from '@playwright/test';
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'];
const b = await chromium.launch({ args });
if (process.argv[2] !== 'load') {
  const p = await b.newPage({ viewport: { width: 390, height: 300 } }); await p.goto('http://localhost:5199/'); await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
  const cdp = await p.context().newCDPSession(p), out = [];
  await p.evaluate(() => { const a = dev.app; a.store.data.settings.quality = 'low'; a.applySettings(); dev.hold(); dev.unlockAll(); a.input.keys.lock = () => undefined; a.pause = () => undefined; a.stage.setScale(0.3); a.store.data.upgrades = dev.upgrades(); a.store.data.difficulty = 'easy'; dev.start('endless'); dev.bot(); });
  for (let m = 0; m <= 10; m++) {
    if (m) await p.evaluate(() => { const a = dev.app; for (let t = 0; t < 600; t++) { if (a.session.run.outcome !== 'running') { dev.start('endless'); dev.bot(); } for (let k = 0; k < 6; k++) a.session.skip(1 / 60); a.session.sim.events.drain((e) => { a.stage.effects.handle(e, a.session.sim); a.hud.event(e, a.session.run); }); if (t % 4 === 0) { a.stage.render(a.session.sim, 1, 0.4); a.hud.update(a.session.sim, a.session.run, 0.4); } } });
    await cdp.send('HeapProfiler.collectGarbage'); out.push(await p.evaluate(() => (performance.memory.usedJSHeapSize / 1e6).toFixed(1) + 'MB g' + dev.stats().geometries + ' t' + dev.stats().textures));
  }
  console.log('heap by simulated minute:', out.join(' | '));
} else for (const [name, cpu, w, h] of [['desktop', 1, 1440, 900], ['phone-like, CPU x4 slower', 4, 390, 844]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu }); let bytes = 0; await cdp.send('Network.enable'); cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  await p.goto('http://localhost:4175/'); await p.waitForFunction(() => performance.getEntriesByName('ready').length > 0); console.log(name, 'menu ready ms:', await p.evaluate(() => Math.round(performance.getEntriesByName('ready')[0].startTime)), 'bytes:', bytes); await p.close();
}
await b.close();
