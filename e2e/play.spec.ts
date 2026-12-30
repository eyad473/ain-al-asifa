import { expect } from '@playwright/test';
import { button, hold, layout, open, ready, shot, SIZES, test } from './kit';

declare const dev: any;
const go = (id: string) => { dev.unlockAll(); dev.app.input.keys.lock = () => undefined; dev.start(id); dev.run(0.2); };
test.describe('keyboard, mouse and pad', () => {
  test.use({ viewport: SIZES.desk });
  test('flies, fires and switches views; remapped keys act and persist', async ({ page }) => {
    await open(page); await hold(page); await page.evaluate(go, 'takeoff');
    const pos = () => page.evaluate(() => { const p = dev.app.session.sim.player; return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, m: p.missiles, f: p.flares, c: p.clusters, shots: dev.app.session.sim.stats.shots, mode: dev.app.stage.rig.mode, th: dev.app.stage.thermal }; });
    const a = await pos(); await page.keyboard.down('KeyW'); await page.evaluate(() => dev.run(1)); await page.keyboard.up('KeyW'); const b = await pos(); expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(6);
    await page.keyboard.down('Space'); await page.evaluate(() => dev.run(1)); await page.keyboard.up('Space'); expect((await pos()).y).toBeGreaterThan(b.y + 3);
    await page.mouse.move(700, 450); await page.mouse.down(); await page.evaluate(() => dev.run(0.5)); await page.mouse.up(); expect((await pos()).shots).toBeGreaterThan(2);
    await page.mouse.click(700, 450, { button: 'right' }); await page.evaluate(() => dev.run(0.2)); expect((await pos()).m).toBeLessThan(a.m);
    await page.keyboard.press('KeyG'); await page.evaluate(() => dev.run(0.2)); expect((await pos()).f).toBe(a.f - 1);
    await page.keyboard.press('KeyF'); await page.evaluate(() => dev.run(0.2)); expect((await pos()).c).toBe(a.c - 1);
    await page.keyboard.press('KeyT'); await page.keyboard.press('KeyC'); await page.evaluate(() => dev.run(0.2)); expect(await pos()).toMatchObject({ mode: 'fpv', th: true }); await shot(page, 'thermal-fpv');
    await page.keyboard.press('Escape'); await page.evaluate(() => dev.run(0.1)); await expect(button(page, 'تابع')).toBeVisible();
    await button(page, 'الإعدادات').click(); await page.getByRole('tab', { name: 'الأزرار' }).click(); await page.locator('[data-key=forward]').click(); await page.keyboard.press('KeyI'); await expect(page.locator('[data-key=forward]')).toHaveText('I');
    await button(page, 'رجوع').click(); await button(page, 'تابع').click(); expect(await page.evaluate(() => dev.app.mode)).toBe('countdown'); await page.evaluate(() => dev.run(3.2)); expect(await page.evaluate(() => dev.app.mode)).toBe('playing');
    const c = await pos(); await page.keyboard.down('KeyI'); await page.evaluate(() => dev.run(1)); await page.keyboard.up('KeyI'); const d = await pos(); expect(Math.hypot(d.x - c.x, d.z - c.z)).toBeGreaterThan(6);
    await page.reload(); await ready(page); expect(await page.evaluate(() => dev.app.store.data.settings.keys.forward)).toBe('KeyI');
  });
  test('gamepad flies and drives menus', async ({ page }) => {
    await page.addInitScript(() => { const pad = { connected: true, mapping: 'standard', index: 0, id: 'test', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })), timestamp: 0 }; Object.assign(window, { pad }); navigator.getGamepads = () => [pad as unknown as Gamepad]; });
    await open(page); await hold(page);
    const press = (n: number) => page.evaluate((i) => { const p = (window as any).pad; p.buttons[i] = { pressed: true, value: 1 }; p.timestamp++; dev.run(0.1); p.buttons[i] = { pressed: false, value: 0 }; p.timestamp++; dev.run(0.1); }, n);
    await press(13); await press(13); expect(await page.evaluate(() => document.activeElement!.textContent)).toContain('الحظيرة'); await press(0); await expect(page.locator('.hangar')).toBeVisible(); await press(1); await expect(page.locator('.title')).toBeVisible();
    await page.evaluate(go, 'takeoff'); const d = await page.evaluate(() => { const p = dev.app.session.sim.player, z = p.z, x = p.x, q = (window as any).pad; q.axes = [0, -1, 0, 0]; q.buttons[7] = { pressed: true, value: 1 }; q.timestamp++; dev.run(1); return [Math.hypot(p.x - x, p.z - z), dev.app.session.sim.stats.shots, dev.app.input.device]; });
    expect(d[0]).toBeGreaterThan(6); expect(d[1]).toBeGreaterThan(3); expect(d[2]).toBe('pad'); await press(9); await expect(button(page, 'تابع')).toBeVisible();
  });
  test('leaving the page pauses, returning counts down', async ({ page }) => {
    await open(page); await hold(page); await page.evaluate(go, 'convoy');
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); expect(await page.evaluate(() => dev.app.mode)).toBe('paused');
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await button(page, 'تابع').click(); await page.evaluate(() => dev.run(0.2)); await expect(page.locator('.count')).toHaveText('3');
  });
  test('checkpoint survives a reload', async ({ page }) => {
    await open(page); await hold(page); await page.evaluate(go, 'convoy'); await page.evaluate(() => dev.bot()); let r = null;
    for (let i = 0; i < 20 && !r; i++) r = await page.evaluate(() => { dev.skip(10, 0.05); dev.app.pause(); const v = dev.app.store.data.resume; if (!v) { dev.app.unpause(); dev.run(3.2, 10); } return v; });
    expect(r).toBeTruthy(); await page.reload(); await ready(page); await button(page, /^تابع المهمة/).click(); await hold(page); expect(await page.evaluate(() => [dev.app.session.id, dev.app.session.run.stageIdx > 0])).toEqual(['convoy', true]);
  });
  test('an explosion looks like one', async ({ page }) => {
    await open(page); await page.evaluate(() => { dev.app.store.data.settings.quality = 'medium'; dev.app.applySettings(); }); await hold(page); await page.evaluate(go, 'convoy');
    await page.evaluate(() => { const w = dev.app.world, [x, z] = w.terrain.roads.convoy?.[4] ?? Object.values(w.terrain.roads as Record<string, [number, number][]>)[0]![6]!, id = dev.spawn('tank', x, z, 1), cx = x + 15, cz = z + 15, h = w.ground(cx, cz) + 5; dev.look(cx, 5, cz, Math.PI / 4, Math.atan2(w.ground(x, z) + 3 - h, 21)); dev.run(0.3); dev.kill(id); dev.run(0.25); }); await shot(page, 'explosion-1'); await page.evaluate(() => dev.run(1.2)); await shot(page, 'explosion-2');
  });
});
test.describe('touch', () => {
  test.use({ viewport: SIZES.phone, hasTouch: true, isMobile: true });
  test('stick, aim-while-firing, buttons and layout editor', async ({ page }) => {
    await open(page); await hold(page); await page.evaluate(go, 'takeoff'); await layout(page);
    const cdp = await page.context().newCDPSession(page), touch = (type: string, pts: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts });
    const st = () => page.evaluate(() => { const p = dev.app.session.sim.player; return { x: p.x, z: p.z, yaw: p.yaw, shots: dev.app.session.sim.stats.shots, m: p.missiles, th: dev.app.stage.thermal }; });
    const box = async (id: string) => { const b = (await page.locator(`[data-btn=${id}]`).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const a = await st(), stick = { x: 100, y: 740, id: 1 }, fire = { ...(await box('fire')), id: 2 };
    await touch('touchStart', [stick]); await touch('touchMove', [{ ...stick, y: 680 }]); await touch('touchStart', [{ ...stick, y: 680 }, fire]); await touch('touchMove', [{ ...stick, y: 680 }, { ...fire, x: fire.x - 60 }]); await page.evaluate(() => dev.run(1)); await touch('touchEnd', []);
    const b = await st(); expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(6); expect(b.shots).toBeGreaterThan(3); expect(Math.abs(b.yaw - a.yaw)).toBeGreaterThan(0.05);
    const m = await box('missile'); await page.touchscreen.tap(m.x, m.y); await page.evaluate(() => dev.run(0.2)); expect((await st()).m).toBeLessThan(b.m);
    const t = await box('thermal'); await page.touchscreen.tap(t.x, t.y); await page.evaluate(() => dev.run(0.2)); expect((await st()).th).toBe(true); await shot(page, 'touch-thermal');
    await page.locator('.pausebtn').tap(); await button(page, 'الإعدادات').tap(); await button(page, 'عدّل المواضع والأحجام').tap();
    const f0 = await box('fire'); await touch('touchStart', [{ ...f0, id: 3 }]); await touch('touchMove', [{ x: f0.x - 50, y: f0.y - 40, id: 3 }]); await touch('touchEnd', []); const f1 = await box('fire'); expect(f1.x).toBeCloseTo(f0.x - 50, 0); expect(f1.y).toBeCloseTo(f0.y - 40, 0); await shot(page, 'touch-editor');
    await button(page, 'تم').tap(); await page.getByRole('switch', { name: 'وضع اليد اليسرى' }).tap(); await button(page, 'رجوع').tap(); await button(page, 'تابع').tap(); await page.evaluate(() => dev.run(3.3)); expect((await box('fire')).x).toBeLessThan(195); await layout(page); await shot(page, 'touch-lefty');
  });
});
test.describe('touch panel reported as a mouse', () => {
  test.use({ viewport: SIZES.phone, hasTouch: true, isMobile: false });
  test('the first tap brings up the touch controls', async ({ page }) => {
    await page.addInitScript(() => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => real(q === '(pointer: coarse)' ? 'not all' : q); });
    await open(page); await hold(page); await page.evaluate(go, 'takeoff'); await expect(page.locator('[data-btn=fire]')).toBeHidden();
    await page.touchscreen.tap(195, 420); await page.evaluate(() => dev.run(0.2)); await expect(page.locator('[data-btn=fire]')).toBeVisible();
    expect(await page.evaluate(() => [dev.app.input.device, dev.app.mode, document.pointerLockElement])).toEqual(['touch', 'playing', null]);
  });
});
