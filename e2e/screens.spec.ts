import { expect } from '@playwright/test';
import { button, hold, layout, open, shot, type Size, SIZES, test } from './kit';

declare const dev: any;
for (const size of Object.keys(SIZES) as Size[]) test.describe(size, () => {
  test.use({ viewport: SIZES[size], hasTouch: size !== 'desk', isMobile: size !== 'desk' });
  test('every screen fits and its buttons work', async ({ page }) => {
    await open(page); await hold(page); await page.evaluate(() => { dev.unlockAll(); dev.app.store.data.points = 2400; dev.app.toMenu('title'); dev.run(0.2); });
    await layout(page); await shot(page, `menu-${size}`);
    await button(page, /^الحملة/).click(); await layout(page); await shot(page, `campaign-${size}`);
    for (const m of ['أول إقلاع', 'مقر القيادة', 'الصمود']) { await page.getByRole('option', { name: m }).click(); await expect(page.locator('.mission-info h2')).toHaveText(m); }
    await page.getByRole('radio', { name: 'صعب' }).click(); expect(await page.evaluate(() => dev.app.store.data.difficulty)).toBe('hard');
    await button(page, 'رجوع').click();
    await button(page, /^الحظيرة/).click(); await page.evaluate(() => dev.run(0.1)); await layout(page);
    await page.locator('[data-up]').first().click(); await button(page, /ركّبها مقابل/).click(); expect(await page.evaluate(() => [dev.app.store.data.upgrades.length, dev.app.store.data.points])).toEqual([1, 2100]);
    await page.getByRole('radio', { name: 'العُقاب' }).click(); expect(await page.evaluate(() => [dev.app.store.data.drone, dev.app.menu.sim.player.spec.id])).toEqual(['heavy', 'heavy']);
    await page.evaluate(() => dev.run(0.1)); await shot(page, `hangar-${size}`); await button(page, 'رجوع').click();
    await button(page, /^السجل/).click(); await layout(page); await shot(page, `record-${size}`); await button(page, 'رجوع').click();
    await button(page, /^الإعدادات/).click();
    for (const t of ['التحكم', 'الأزرار', 'الصوت', 'الصورة', 'الإتاحة']) { await page.getByRole('tab', { name: t }).click(); await layout(page); await shot(page, `settings-${t}-${size}`); }
    // The largest text size must not break anything either.
    await page.getByRole('radio', { name: 'كبير جدًا' }).click(); await layout(page); await button(page, 'رجوع').click(); await layout(page); await shot(page, `menu-large-${size}`);
  });
});
