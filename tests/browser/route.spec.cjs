const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ context, page }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:8766(?:\/|$))/, (route) => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
});

// Shows a route of several moves.
async function showLongRoute(page) {
  await page.evaluate(() => {
    nextTarget = targets.at(-1).square;
  });
  await page.locator('#showRoute').click();
  await expect(page.locator('#flowPulse path')).not.toHaveCount(0);
}

// Where the pulse's peak is on the board, in units from the start of the whole route.
function pulsePeak(page) {
  return page.evaluate(() => {
    const steps = flowGeometry.steps;
    const passed = steps.length - document.querySelectorAll('.flow-step').length;
    const offset = parseFloat(getComputedStyle(document.querySelector('#flowPulse path')).strokeDashoffset);
    return (((steps[passed].start - offset) % 180) + 180) % 180;
  });
}

test('the pulse carries on from where it was when the knight follows the route', async ({ page }) => {
  await page.goto('/');
  await showLongRoute(page);
  // Stopped at a known time, so any difference comes from redrawing the route.
  await page.evaluate(() => {
    const [animation] = document.getElementById('flowPulse').getAnimations();
    animation.pause();
    animation.currentTime = 500;
  });
  const before = await pulsePeak(page);
  expect(before).toBeCloseTo((110 + 80) % 180, 1);

  const next = await page.evaluate(() => cachedRoute[1]);
  await page.locator(`[data-square="${next}"]`).click();
  await expect(page.locator('#moveCount')).toHaveText('1');
  expect(await pulsePeak(page)).toBeCloseTo(before, 1);
  expect(await page.evaluate(() => document.getElementById('flowPulse').getAnimations()[0].currentTime)).toBe(500);
});

test('reduced motion shows the pulse standing still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await showLongRoute(page);
  expect(await page.evaluate(() => document.getElementById('flowPulse').getAnimations().length)).toBe(0);
  expect(await pulsePeak(page)).toBeCloseTo(110, 1);
});

test('nothing animates while no route is shown', async ({ page }) => {
  await page.goto('/');
  const running = () => page.evaluate(() => document.getElementById('routeOverlay').getAnimations({ subtree: true }).length);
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
    await expect
      .poll(() =>
        page.evaluate(() => {
          const overlay = document.getElementById('routeOverlay').getBoundingClientRect();
          const board = document.querySelector('.board-b72b1').getBoundingClientRect();
          return ['left', 'top', 'width', 'height'].every((side) => Math.abs(overlay[side] - board[side]) < 0.1);
        }),
      )
      .toBe(true);
  }
});
