const { test, expect } = require('@playwright/test');
const { boxOf, centerOf } = require('./box.cjs');

test.beforeEach(async ({ context, page }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:8766(?:\/|$))/, (route) => route.abort());
  await page.goto('/');
});

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} name
 */
function square(page, name) {
  return page.locator(`#board [data-square="${name}"]`);
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} name
 */
function knight(page, name) {
  return square(page, name).locator('img[data-piece="wN"]');
}

/** @param {import('@playwright/test').Page} page */
function ghost(page) {
  return page.locator('body > img.piece-417db');
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} source
 * @param {string} target
 */
async function holdMouseDrag(page, source, target) {
  const from = await centerOf(knight(page, source));
  const to = await centerOf(square(page, target));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y);
  await expect(ghost(page)).toBeVisible();
}

/** @param {import('@playwright/test').Page} page */
async function expectFreshRun(page) {
  await expect(page.locator('#moveCount')).toHaveText('0');
  await expect(page.locator('#timerDisplay')).toHaveText('00:00:00');
  expect(await page.evaluate(() => t_start)).toBeNull();
  await expect(ghost(page)).toBeHidden();
  await expect(knight(page, 'h8')).toBeVisible();
}

test('confirming Reset while holding a drag discards the release', async ({ page }) => {
  await square(page, 'g6').click();
  await square(page, 'h8').click();
  await expect(page.locator('#moveCount')).toHaveText('2');

  await holdMouseDrag(page, 'h8', 'g6');

  await page.locator('#reset').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#cancelReset')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#confirmReset')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#resetConfirm')).toBeHidden();
  await page.mouse.up();

  await expectFreshRun(page);
});

test('Rewind discards a held drag and keeps the timer running', async ({ page }) => {
  await square(page, 'g6').click();
  await square(page, 'h8').click();
  const startedAt = await page.evaluate(() => t_start);
  expect(startedAt).not.toBeNull();
  await holdMouseDrag(page, 'h8', 'g6');

  await page.locator('#rewind').focus();
  await page.keyboard.press('Enter');
  await page.mouse.up();

  await expect(page.locator('#undoCount')).toHaveText('1');
  await expect(page.locator('#moveCount')).toHaveText('0');
  await expect(knight(page, 'h8')).toBeVisible();
  await expect(ghost(page)).toBeHidden();
  expect(await page.evaluate(() => t_start)).toBe(startedAt);
});

test('a keyboard move cancels a held drag', async ({ page }) => {
  await square(page, 'g6').click();
  await holdMouseDrag(page, 'g6', 'e7');

  await square(page, 'h8').focus();
  await page.keyboard.press('Enter');
  await expect(ghost(page)).toBeHidden();
  await page.mouse.up();

  await expect(knight(page, 'h8')).toBeVisible();
  await expect(page.locator('#moveCount')).toHaveText('2');
});

test('window blur cancels a held mouse drag', async ({ page }) => {
  await holdMouseDrag(page, 'h8', 'g6');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up();
  await expectFreshRun(page);
});

test('resizing the board cancels a held drag', async ({ page }) => {
  await holdMouseDrag(page, 'h8', 'g6');
  await page.setViewportSize({ width: 1280, height: 768 });
  await expect(ghost(page)).toBeHidden();
  const to = await centerOf(square(page, 'g6'));
  await page.mouse.move(to.x, to.y);
  await page.mouse.up();
  await expectFreshRun(page);
});

test('a resize that only moves the board cancels a held drag', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const before = await boxOf(square(page, 'g6'));
  await holdMouseDrag(page, 'h8', 'g6');
  await page.setViewportSize({ width: 390, height: 944 });
  await expect(ghost(page)).toBeHidden();
  const after = await boxOf(square(page, 'g6'));
  // Same size, new place: where the drag last saw the squares no longer holds.
  expect(after.width).toBe(before.width);
  expect(after.y).not.toBe(before.y);
  await page.mouse.up();
  await expectFreshRun(page);
});

for (const { name, open, dialog, close } of [
  { name: 'Reset', open: '#reset', dialog: '#resetConfirm', close: '#cancelReset' },
  { name: 'Stats', open: '#statsButton', dialog: '#statsPanel', close: '#closeStats' },
  { name: 'Help', open: '#howToButton', dialog: '#howTo', close: '#closeHowTo' },
]) {
  test(`opening ${name} while holding a drag cancels it`, async ({ page }) => {
    await holdMouseDrag(page, 'h8', 'g6');

    await page.locator(open).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator(dialog)).toBeVisible();
    await expect(ghost(page)).toBeHidden();
    await expect(knight(page, 'h8')).toBeVisible();

    // Moving over the board and releasing, with the dialog open or after closing it, drops nothing.
    const over = await centerOf(square(page, 'e7'));
    await page.mouse.move(over.x, over.y);
    await expect(page.locator('#board .highlight2-9c5d2')).toHaveCount(0);
    await page.mouse.up();
    await page.locator(close).click();
    await expect(page.locator(dialog)).toBeHidden();
    await expectFreshRun(page);
  });
}

test.describe('touch input', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('a system-canceled touch restores the knight and clears the drag ghost', async ({ context, page }) => {
    const touch = await context.newCDPSession(page);
    const from = await centerOf(knight(page, 'h8'));
    const to = await centerOf(square(page, 'g6'));
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
    await expect(ghost(page)).toBeVisible();
    await expect(knight(page, 'h8')).toBeHidden();

    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });

    await expectFreshRun(page);
    await square(page, 'g6').tap();
    await expect(knight(page, 'g6')).toBeVisible();
    await expect(page.locator('#moveCount')).toHaveText('1');
  });

  test('lifting a second finger over a legal square does not play the dragged knight', async ({ context, page }) => {
    const touch = await context.newCDPSession(page);
    const from = await centerOf(knight(page, 'h8'));
    const to = await centerOf(square(page, 'g6'));
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ ...from, id: 1 }],
    });
    await expect(ghost(page)).toBeVisible();
    // Second finger lands and lifts over g6 while finger 1 is still holding h8.
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ ...from, id: 1 }, { ...to, id: 2 }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [{ ...to, id: 2 }],
    });
    await expect(page.locator('#moveCount')).toHaveText('0');
    await expect(ghost(page)).toBeVisible();
    // Releasing finger 1 back on h8 leaves 0 moves played.
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [{ ...from, id: 1 }],
    });
    await expectFreshRun(page);
  });
});
