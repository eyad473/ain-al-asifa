import { expect, type Page, test as base } from '@playwright/test';

export const SIZES = { phone: { width: 390, height: 844 }, wide: { width: 844, height: 390 }, desk: { width: 1440, height: 900 } };
export type Size = keyof typeof SIZES;
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const dev: any;
/** Every test fails on any console error or warning, apart from messages the headless driver itself prints. */
export const test = base.extend<{ watch: string[] }>({
  watch: [async ({ page }, use) => {
    const bad: string[] = [];
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall due to ReadPixels|KHR_parallel_shader_compile/.test(m.text())) bad.push(m.text()); });
    page.on('pageerror', (e) => bad.push(e.message));
    await use(bad); expect(bad, 'console must stay clean').toEqual([]);
  }, { auto: true }],
});
export async function open(page: Page, save?: object | string): Promise<void> {
  // Pointer lock is unavailable without a real window; the game must work either way.
  if (save !== undefined) await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('ain-al-asifa', s); sessionStorage.setItem('seeded', '1'); } }, typeof save === 'string' ? save : JSON.stringify(save));
  await page.goto('/'); await ready(page);
}
export const ready = async (page: Page): Promise<void> => { await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && !document.getElementById('splash'), null, { timeout: 60_000 }); };
export async function shot(page: Page, name: string): Promise<void> { await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => 0)))); await page.screenshot({ path: `shots/e2e/${name}.png` }); }
/** Freezes drawing between checks: software GL would otherwise eat the whole CPU. */
export const hold = (page: Page, on = true): Promise<void> => page.evaluate((v) => dev.hold(v), on);
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
/** Text must be legible, inside the screen, and controls big enough to touch. */
export async function layout(page: Page): Promise<void> {
  const issues = await page.evaluate(() => {
    const out: string[] = [], W = innerWidth;
    for (const e of document.querySelectorAll<HTMLElement>('#app *')) {
      if (e.offsetParent === null || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions)) continue;
      const r = e.getBoundingClientRect(), own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()); if (!r.width || e.closest('.sr')) continue;
      if (own && parseFloat(getComputedStyle(e).fontSize) < 13) out.push(`small text ${e.className} ${e.textContent}`);
      if (own && !e.closest('.tabs') && (r.left < -1 || r.right > W + 1)) out.push(`outside ${e.className} ${e.textContent}`);
      if (own && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline' && getComputedStyle(e).overflowX !== 'visible') out.push(`clipped ${e.className} ${e.textContent}`);
      if (e.tagName === 'BUTTON' && !e.classList.contains('pin') && (r.height < 43.5 || r.width < 43.5)) out.push(`small button ${e.className} ${r.width}x${r.height}`);
    }
    if (document.documentElement.scrollWidth > W) out.push('page scrolls sideways');
    return out;
  });
  expect(issues).toEqual([]);
}
