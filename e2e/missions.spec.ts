import { expect } from '@playwright/test';
import { button, hold, layout, open, shot, type Size, SIZES, test } from './kit';

declare const dev: any;
/** Real damage until the hull and the one-time rescue are both spent. */
const kill = () => { const s = dev.app.session; let o = 'running'; for (let k = 0; k < 9 && o === 'running'; k++) { s.sim.player.invulnUntil = 0; s.sim.hurtPlayer(400, 0, 0, 0, 'enemy'); o = dev.skip(1.2, 0.05); } return o; };
const IDS = ['takeoff', 'convoy', 'nighthunt', 'umbrella', 'stormeye', 'raid', 'citadel', 'endless'];
IDS.forEach((id, i) => {
  const size = (['desk', 'phone', 'wide'] as Size[])[i % 3]!;
  test.describe(id, () => {
    test.use({ viewport: SIZES[size], hasTouch: size !== 'desk', isMobile: size !== 'desk' });
    test('is won by play and lost by damage, with results', async ({ page }) => {
      await open(page); await hold(page);
      await page.evaluate((m) => { dev.unlockAll(); delete dev.app.store.data.missions[m]; dev.app.store.data.difficulty = 'easy'; dev.app.store.data.upgrades = dev.upgrades(); dev.app.toMenu('title'); dev.start(m); dev.bot(); dev.skip(14, 0.8); }, id);
      await layout(page); await shot(page, `mission-${id}`);
      let out = 'running';
      // A pilot may fall and carry on from the last checkpoint, exactly as a player would.
      for (let n = 0; n < 60 && out !== 'won'; n++) {
        out = await page.evaluate(() => dev.skip(15, 0.05));
        // Endless has no finish line: once past the milestone wave the test ends the flight itself.
        if (id === 'endless' && await page.evaluate(() => dev.app.session.run.wave > 5)) out = await page.evaluate(kill);
        if (out === 'lost') { await page.evaluate(() => dev.run(3.2, 10)); await button(page, /ارجع إلى نقطة الحفظ|أعد المهمة/).first().click(); await page.evaluate(() => dev.bot()); out = 'running'; }
      }
      expect(out).toBe('won'); await page.evaluate(() => dev.run(3.2, 10));
      await layout(page); await shot(page, `won-${id}`);
      const s = await page.evaluate((m) => { const d = dev.app.store.data; return { ...d.missions[m], points: d.points }; }, id); expect(s.won).toBe(true); expect(s.stars).toBeGreaterThan(0); expect(s.points).toBeGreaterThan(0);
      await page.evaluate((m) => { dev.start(m); dev.skip(1, 0.1); }, id); await page.evaluate(kill); await page.evaluate(() => dev.run(3.4, 10));
      await expect(page.locator('.result.lost')).toBeVisible(); await layout(page); await shot(page, `lost-${id}`);
      await button(page, 'القائمة').click(); await expect(page.locator('.title')).toBeVisible();
    });
  });
});
