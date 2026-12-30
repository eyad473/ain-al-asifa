import { expect } from '@playwright/test';
import { button, layout, open, shot, SIZES, test } from './kit';

/** The page side of the Android shell, with the shell's half faked. */
test.use({ viewport: SIZES.wide });
test('the app offers an update and the back key walks the screens', async ({ page }) => {
  await page.addInitScript(() => { const w = window as any; w.calls = []; w.AndroidApp = { version: () => '1.1.0', check: () => { w.calls.push('check'); setTimeout(() => w.appEvent('available', '1.2.0'), 50); }, install: () => { w.calls.push('install'); w.appEvent('downloading', '40'); } }; });
  await open(page); const back = () => page.evaluate(() => (window as any).appBack());
  await expect(button(page, /حدّث اللعبة/)).toBeVisible(); await layout(page); await shot(page, 'android-title');
  await button(page, /^الإعدادات/).click(); await page.getByRole('tab', { name: 'الإتاحة' }).click();
  await expect(page.getByText('الإصدار 1.2.0 جاهز للتنزيل')).toBeAttached(); await button(page, 'حدّث الآن').click(); await expect(page.getByText('ننزّل التحديث 40%')).toBeVisible(); await layout(page); await shot(page, 'android-settings');
  expect(await page.evaluate(() => (window as any).calls)).toEqual(['check', 'install']);
  expect(await back()).toBe(true); await expect(button(page, /^الحملة/)).toBeVisible(); expect(await back()).toBe(false);
  await page.evaluate(() => { (window as any).dev.start('convoy'); }); expect(await back()).toBe(true); await expect(page.getByRole('dialog', { name: 'إيقاف مؤقت' })).toBeVisible();
});
