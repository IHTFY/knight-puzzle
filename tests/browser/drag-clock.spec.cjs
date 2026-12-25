const { test, expect } = require('@playwright/test');
const { centerOf } = require('./box.cjs');

test.beforeEach(async ({ context, page }) => {
  // Nothing outside the local server is requested: no real ad, no loader.
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:8766(?:\/|$))/, (route) => route.abort());
  await page.setViewportSize({ width: 412, height: 915 });
  await page.clock.install();
  await page.goto('/');
});

// Moves the pointer over several squares so the drag library reports the piece
// passing them, then releases on the target.
/**
 * @param {import('@playwright/test').Page} page
 * @param {string} from
 * @param {string} to
 */
async function drag(page, from, to) {
  const source = await centerOf(page.locator(`[data-square="${from}"] img`));
  const target = await centerOf(page.locator(`[data-square="${to}"]`));
  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 8 });
  await page.mouse.up();
}

test('a rejected drag leaves the clock at zero', async ({ page }) => {
  await drag(page, 'h8', 'h6');
  await expect(page.locator('[data-square="h8"] img')).toBeVisible();
  await page.clock.runFor(2200);
  await expect(page.locator('#timerDisplay')).toHaveText('00:00:00');
  await expect(page.locator('#moveCount')).toHaveText('0');
});

test('a legal drag starts the clock', async ({ page }) => {
  await drag(page, 'h8', 'g6');
  await expect(page.locator('#moveCount')).toHaveText('1');
  await expect(page.locator('#timerDisplay')).not.toHaveText('00:00:00');
});
