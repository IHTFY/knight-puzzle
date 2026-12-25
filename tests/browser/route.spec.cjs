const { test, expect } = require('@playwright/test');
const { boxOf } = require('./box.cjs');

test.beforeEach(async ({ context, page }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:8766(?:\/|$))/, (route) => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
});

// Shows a route of several moves.
/** @param {import('@playwright/test').Page} page */
async function showLongRoute(page) {
  await page.evaluate(() => {
    const last = targets.at(-1);
    if (!last) throw new Error('There are no targets');
    nextTarget = last.square;
  });
  await page.locator('#showRoute').click();
  await expect(page.locator('#flowPulse path')).not.toHaveCount(0);
}

// Where the pulse's peak is on the board, in units from the start of the whole route.
/** @param {import('@playwright/test').Page} page */
async function pulsePeak(page) {
  const offset = await page
    .locator('#flowPulse path')
    .first()
    .evaluate((path) => parseFloat(getComputedStyle(path).strokeDashoffset));
  const start = await page.evaluate(() => {
    const steps = flowGeometry?.steps ?? [];
    return steps[steps.length - document.querySelectorAll('.flow-step').length]?.start;
  });
  if (start === undefined) throw new Error('No route is shown');
  return (((start - offset) % 180) + 180) % 180;
}

/** @param {import('@playwright/test').Page} page */
function pulseTimes(page) {
  return page
    .locator('#flowPulse')
    .evaluate((pulse) => pulse.getAnimations().map((animation) => animation.currentTime));
}

test('the pulse carries on from where it was when the knight follows the route', async ({ page }) => {
  await page.goto('/');
  await showLongRoute(page);
  // Stopped at a known time, so any difference comes from redrawing the route.
  await page.locator('#flowPulse').evaluate((pulse) => {
    for (const animation of pulse.getAnimations()) {
      animation.pause();
      animation.currentTime = 500;
    }
  });
  const before = await pulsePeak(page);
  expect(before).toBeCloseTo((110 + 80) % 180, 1);

  const next = await page.evaluate(() => cachedRoute[1] ?? '');
  await page.locator(`[data-square="${next}"]`).click();
  await expect(page.locator('#moveCount')).toHaveText('1');
  expect(await pulsePeak(page)).toBeCloseTo(before, 1);
  expect(await pulseTimes(page)).toEqual([500]);
});

test('reduced motion shows the pulse standing still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await showLongRoute(page);
  expect(await pulseTimes(page)).toEqual([]);
  expect(await pulsePeak(page)).toBeCloseTo(110, 1);
});

test('nothing animates while no route is shown', async ({ page }) => {
  await page.goto('/');
  const running = () => page.locator('#routeOverlay').evaluate((overlay) => overlay.getAnimations({ subtree: true }).length);
  expect(await running()).toBe(0);
  await page.locator('#showRoute').click();
  expect(await running()).toBe(1);
  await page.locator('#showRoute').click();
  expect(await running()).toBe(0);
});

test('the route stays over the squares when the window changes size', async ({ page }) => {
  await page.goto('/');
  await page.locator('#showRoute').click();
  for (const size of [
    { width: 390, height: 844 },
    { width: 390, height: 944 },
    { width: 844, height: 390 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(size);
    await expect(async () => {
      const overlay = await boxOf(page.locator('#routeOverlay'));
      const board = await boxOf(page.locator('.board-b72b1'));
      for (const side of /** @type {const} */ (['x', 'y', 'width', 'height']))
        expect(Math.abs(overlay[side] - board[side])).toBeLessThan(0.1);
    }).toPass({ timeout: 5000 });
  }
});
