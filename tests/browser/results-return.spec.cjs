const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:8766(?:\/|$))/, (route) => route.abort());
});

// Shortest knight route through every target, found in the page from its own rules.
async function finishTour(page) {
  await page.evaluate(() => {
    const free = [];
    for (let file = 0; file < 8; file++)
      for (let rank = 1; rank <= 8; rank++) {
        const square = String.fromCharCode(97 + file) + rank;
        if (!inQVision(square)) free.push(square);
      }
    const route = (from, to) => {
      const queue = [[from]];
      const seen = new Set([from]);
      for (const steps of queue) {
        const last = steps.at(-1);
        if (last === to) return steps.slice(1);
        for (const square of free)
          if (!seen.has(square) && legalKnight(last, square)) {
            seen.add(square);
            queue.push([...steps, square]);
          }
      }
    };
    let at = targets[0].square;
    for (const target of targets.slice(1))
      for (const square of route(at, target.square)) {
        moveTo(square);
        at = square;
      }
  });
  await expect(page.locator('#solvedPanel')).toBeVisible();
}

// Records every layout shift of the board and every board height seen while the board is shown.
async function watchBoard(page) {
  await page.evaluate(() => {
    window.shifts = [];
    window.boardHeights = new Set();
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        if (entry.sources.some((s) => s.node?.id === 'board' || s.node?.closest?.('#board')))
          window.shifts.push(entry.value);
    }).observe({ type: 'layout-shift', buffered: false });
    const sample = () => {
      if (!document.getElementById('layout').hidden)
        window.boardHeights.add(document.getElementById('board').getBoundingClientRect().height);
      requestAnimationFrame(sample);
    };
    sample();
  });
}

const sizes = [
  { width: 390, height: 844 },
  { width: 1366, height: 768 },
];

for (const { width, height } of sizes) {
  for (const button of ['#closeSolved', '#playAgain']) {
    test(`${button} returns to the board without a shift at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await expect(page.locator('#board [data-square]').first()).toBeVisible();
      const boardHeight = await page.evaluate(() => document.getElementById('board').getBoundingClientRect().height);
      await finishTour(page);
      await watchBoard(page);

      await page.locator(button).click();
      await expect(page.locator('#solvedPanel')).toBeHidden();
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100)))));

      const { shifts, heights } = await page.evaluate(() => ({
        shifts: window.shifts,
        heights: [...window.boardHeights],
      }));
      console.log(`${button} ${width}x${height}: layout shift total ${shifts.reduce((a, b) => a + b, 0).toFixed(3)}, board heights painted ${JSON.stringify(heights)}`);
      expect(shifts.reduce((a, b) => a + b, 0)).toBe(0);
      expect(heights.filter((h) => h !== boardHeight)).toEqual([]);
    });
  }
}

test('the board is sized for the new window when returning from results', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await finishTour(page);
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.locator('#closeSolved').click();
  const fits = await page.evaluate(() => {
    const board = document.getElementById('board').getBoundingClientRect();
    const container = document.getElementById('boardContainer').getBoundingClientRect();
    return board.width > 0 && board.width <= container.width && board.height <= container.height + 1;
  });
  expect(fits).toBe(true);
  expect(await page.evaluate(() => document.querySelector('#board [data-square]').getBoundingClientRect().width)).toBeGreaterThan(0);
});
