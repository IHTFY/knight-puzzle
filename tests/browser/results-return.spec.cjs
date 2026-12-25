const { test, expect } = require('@playwright/test');
const { boxOf } = require('./box.cjs');

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:8766(?:\/|$))/, (route) => route.abort());
});

// Shortest knight route through every target, found in the page from its own rules.
/** @param {import('@playwright/test').Page} page */
async function finishTour(page) {
  await page.evaluate(() => {
    const free = Array.from('abcdefgh', (file) => Array.from('12345678', (rank) => file + rank))
      .flat()
      .filter((square) => !inQVision(square));
    /**
     * @param {string} from
     * @param {string} to
     */
    const route = (from, to) => {
      /** @type {Map<string, string[]>} */
      const routes = new Map([[from, []]]);
      // Squares added along the way are visited too, nearest first.
      for (const [last, steps] of routes) {
        const next = free.filter((square) => !routes.has(square) && legalKnight(last, square));
        for (const square of next) routes.set(square, [...steps, square]);
      }
      return routes.get(to) ?? [];
    };
    for (const target of targets.slice(1))
      for (const square of route(currentSquare, target.square)) moveTo(square);
  });
  await expect(page.locator('#solvedPanel')).toBeVisible();
}

// Records every layout shift of the board and every board height seen while the board is shown.
/** @param {import('@playwright/test').Page} page */
function watchBoard(page) {
  return page.evaluateHandle(() => {
    const layout = document.getElementById('layout');
    const board = document.getElementById('board');
    if (!layout || !board) throw new Error('The board is missing');
    /** @type {number[]} */
    const shifts = [];
    /** @type {Set<number>} */
    const heights = new Set();
    new PerformanceObserver((list) => {
      const entries = /** @type {LayoutShift[]} */ (list.getEntries());
      for (const entry of entries)
        if (entry.sources.some(({ node }) => board.contains(node))) shifts.push(entry.value);
    }).observe({ type: 'layout-shift', buffered: false });
    const sample = () => {
      if (!layout.hidden) heights.add(board.getBoundingClientRect().height);
      requestAnimationFrame(sample);
    };
    sample();
    return { shifts, heights };
  });
}

const sizes = [
  { name: '390x844', viewport: { width: 390, height: 844 } },
  { name: '1366x768', viewport: { width: 1366, height: 768 } },
];

for (const { name, viewport } of sizes) {
  for (const button of ['#closeSolved', '#playAgain']) {
    test(`${button} returns to the board without a shift at ${name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await expect(page.locator('#board [data-square]').first()).toBeVisible();
      const boardHeight = (await boxOf(page.locator('#board'))).height;
      await finishTour(page);
      const watched = await watchBoard(page);

      await page.locator(button).click();
      await expect(page.locator('#solvedPanel')).toBeHidden();
      await page.evaluate(
        () =>
          new Promise((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 100)));
          }),
      );

      const { shifts, heights } = await watched.evaluate((seen) => ({
        shifts: seen.shifts,
        heights: [...seen.heights],
      }));
      const shift = shifts.reduce((a, b) => a + b, 0);
      console.log(`${button} ${name}: layout shift total ${shift.toFixed(3)}, board heights painted ${JSON.stringify(heights)}`);
      expect(shift).toBe(0);
      expect(heights.filter((h) => h !== boardHeight)).toEqual([]);
    });
  }
}

test('the board is sized for the new window when returning from results', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await finishTour(page);
  await page.setViewportSize({ width: 1000, height: 600 });
  // Waits until the button can be clicked and the window's resize event has run.
  await page.locator('#closeSolved').click({ trial: true });
  // Measured in the same task as the click, before the resize observer could repair the board.
  const { board, container, square } = await page.evaluate(() => {
    /** @param {string} selector */
    const sizeOf = (selector) => {
      const { width, height } = document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
      return { width, height };
    };
    document.getElementById('closeSolved')?.click();
    return {
      board: sizeOf('#board'),
      container: sizeOf('#boardContainer'),
      square: sizeOf('#board [data-square]'),
    };
  });
  expect(board.width).toBeGreaterThan(0);
  expect(board.width).toBeLessThanOrEqual(container.width);
  expect(board.height).toBeLessThanOrEqual(container.height + 1);
  expect(square.width).toBeGreaterThan(0);
});
