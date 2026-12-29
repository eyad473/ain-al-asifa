import { expect } from '@playwright/test';
import { button, hold, open, ready, SIZES, test } from './kit';

declare const dev: any;
const SHIP = 'http://localhost:4175/';
test.use({ viewport: SIZES.desk });
test('every setting changes something and survives a reload', async ({ page }) => {
  await open(page); await hold(page); await button(page, /^الإعدادات/).click(); const read = () => page.evaluate(() => JSON.parse(JSON.stringify(dev.app.store.data.settings))); const before = await read();
  for (const t of ['التحكم', 'الصوت', 'الصورة', 'الإتاحة']) {
    await page.getByRole('tab', { name: t }).click();
    for (const s of await page.locator('.set-body input[type=range]').all()) { await s.focus(); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft'); }
    for (const s of await page.getByRole('switch').all()) await s.click();
    for (const g of await page.getByRole('radiogroup').all()) await g.getByRole('radio').last().click();
  }
  const after = await read(); for (const k of Object.keys(before)) if (!['touch', 'keys', 'touchOpacity'].includes(k)) expect(after[k], k).not.toEqual(before[k]);
  expect(await page.evaluate(() => { const a = dev.app; return { q: a.stage.q.id, flash: a.stage.reduceFlash, shake: a.stage.rig.shakeScale < 1, cb: document.documentElement.classList.contains('cb'), calm: document.documentElement.classList.contains('calm'), text: getComputedStyle(document.documentElement).fontSize }; })).toEqual({ q: 'high', flash: true, shake: true, cb: true, calm: true, text: '20.8px' });
  await page.reload(); await ready(page); expect(await read()).toEqual(after);
  await hold(page); await button(page, /^الإعدادات/).click(); await page.getByRole('tab', { name: 'الإتاحة' }).click(); await button(page, 'استعد الإعدادات الأصلية').click(); expect(await read()).toEqual(before);
});
test('a corrupt save is survived', async ({ page }) => { await open(page, '{"v":3,"missions":'); expect(await page.evaluate(() => dev.app.store.data.points)).toBe(0); });
test('blocked storage is survived and said aloud', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); });
  await page.goto('/'); await ready(page); await expect(page.getByText('المتصفح يمنع الحفظ')).toBeVisible();
});
test('reduced motion is honoured on first run', async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }); await open(page); expect(await page.evaluate(() => [dev.app.store.data.settings.reduceMotion, dev.app.store.data.settings.reduceFlash])).toEqual([true, true]); });
test('ten restarts leak nothing', async ({ page }) => {
  await open(page); await hold(page); await page.evaluate(() => { dev.unlockAll(); dev.app.input.keys.lock = () => undefined; }); const cdp = await page.context().newCDPSession(page); const seen: { heap: number; geometries: number; textures: number; programs: number; nodes: number; owned: number }[] = [];
  for (let i = 0; i < 11; i++) {
    const s = await page.evaluate(() => { dev.start('convoy'); dev.bot(); dev.skip(20, 0.3); return { ...dev.stats(), nodes: document.querySelectorAll('*').length, owned: dev.owned() }; }); await cdp.send('HeapProfiler.collectGarbage'); const heap = await page.evaluate(() => (performance as any).memory.usedJSHeapSize / 1e6); seen.push({ heap, geometries: s.geometries, textures: s.textures, programs: s.programs, nodes: s.nodes, owned: s.owned });
  }
  console.log(seen.map((s) => `${s.heap.toFixed(1)}MB g${s.geometries}/${s.owned} t${s.textures} p${s.programs} n${s.nodes}`).join(' | '));
  const a = seen[2]!, b = seen[10]!; expect(b.textures).toBeLessThanOrEqual(a.textures + 1); expect(b.geometries).toBeLessThanOrEqual(b.owned); expect(b.owned).toBe(a.owned); expect(b.nodes).toBeLessThanOrEqual(a.nodes + 5); expect(b.heap).toBeLessThan(a.heap + 4);
});
test('sound is produced, spatial and follows the sliders', async ({ page }) => {
  await open(page); await page.mouse.click(300, 800); await page.waitForFunction(() => dev.app.audio.ready, null, { timeout: 60_000 }); await hold(page);
  const r = await page.evaluate(async () => { dev.app.input.keys.lock = () => undefined; const a = dev.app.audio, an = a.ctx.createAnalyser(); a.sfx.connect(an); a.music.connect(an); const level = async () => { const b = new Float32Array(2048); let m = 0; for (let i = 0; i < 12; i++) { await new Promise((q) => setTimeout(q, 40)); an.getFloatTimeDomainData(b); for (const v of b) m = Math.max(m, Math.abs(v)); } return m; }; a.setVolumes(1, 0); await new Promise((q) => setTimeout(q, 400)); a.play('boom0', { gain: 1 }); const loud = await level(); a.setVolumes(0, 0); await new Promise((q) => setTimeout(q, 700)); a.play('boom0', { gain: 1 }); return { loud, mute: await level() }; });
  expect(r.loud).toBeGreaterThan(0.05); expect(r.mute).toBeLessThan(0.01);
});
test('the shipped build is clean, installable and plays offline', async ({ page, context }) => {
  const outside: string[] = []; page.on('request', (r) => { if (!r.url().startsWith(SHIP) && !/^(blob|data):/.test(r.url())) outside.push(r.url()); });
  await page.goto(SHIP); await ready(page); expect(await page.evaluate(() => 'dev' in window)).toBe(false); await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(async () => { const k = await caches.keys(); return k.length === 1 && (await (await caches.open(k[0]!)).keys()).length > 8; });
  const cdp = await context.newCDPSession(page), inst = await cdp.send('Page.getInstallabilityErrors'); expect(inst.installabilityErrors.map((e) => e.errorId).filter((e) => e !== 'in-incognito')).toEqual([]);
  await context.setOffline(true); await page.reload(); await ready(page); await expect(page.locator('.logo')).toBeVisible(); await button(page, /^ابدأ/).click(); await button(page, 'أقلع').click(); await expect(page.locator('.goal')).not.toBeEmpty({ timeout: 30_000 }); expect(outside).toEqual([]);
});
