const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

/** @typedef {'opens' | 'closed' | 'busy' | 'fails' | 'missing'} Sheet */
/** @typedef {{ touch: boolean, sheet: Sheet }} Options */

/**
 * Replaces the share sheet and the clipboard, and keeps what each one was given.
 * @param {import('@playwright/test').Page} page
 * @param {Options} options
 */
const stub = (page, options) =>
  page.addInitScript(({ touch, sheet }) => {
    const realMatch = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      query === '(pointer: coarse)' ? /** @type {MediaQueryList} */ ({ matches: touch }) : realMatch(query);
    /** @param {string} name @param {unknown} value */
    const log = (name, value) => (document.documentElement.dataset[name] = JSON.stringify(value));
    /** @type {Partial<Record<Sheet, string>>} */
    const errors = { closed: 'AbortError', busy: 'InvalidStateError', fails: 'NotAllowedError' };
    const error = errors[sheet];
    /** @param {ShareData} data */
    const opened = (data) => {
      log('shared', data);
      return error ? Promise.reject(new DOMException('', error)) : Promise.resolve();
    };
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: sheet === 'missing' ? undefined : opened,
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (/** @type {string} */ text) => {
          log('copied', text);
          return Promise.resolve();
        },
      },
    });
  }, options);

/**
 * Finishes the tour along the shortest routes, then shares it.
 * @param {import('@playwright/test').Page} page
 * @param {Options} options
 */
async function shareAResult(page, options) {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:8766(?:\/|$))/, (route) => route.abort());
  await stub(page, options);
  await page.goto('/');
  await page.evaluate(() => {
    const squares = Array.from('abcdefgh', (file) => Array.from('12345678', (rank) => file + rank))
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
        const next = squares.filter((square) => !routes.has(square) && legalKnight(last, square));
        for (const square of next) routes.set(square, [...steps, square]);
      }
      return routes.get(to) ?? [];
    };
    for (const target of targets.slice(1))
      for (const square of route(currentSquare, target.square)) moveTo(square);
  });
  await page.locator('#shareResult').click();
}

const RESULT =
  /^Knight Puzzle · 35 targets\n([⬛🟢]{7}🐴\n)([⬛🟢]{8}\n){2}⬛{3}👑⬛{4}\n([⬛🟢]{8}\n){4}158 moves \(par 158\) · 0:0\d\nhttps:\/\/knightpuzzle\.ihtfy\.com$/u;

/** @param {import('@playwright/test').Page} page @param {'shared' | 'copied'} name */
async function logged(page, name) {
  /** @type {unknown} */
  const value = JSON.parse((await page.locator('html').getAttribute(`data-${name}`)) ?? 'null');
  return value;
}

test('with a mouse the result is copied and the button says so', async ({ page }) => {
  await shareAResult(page, { touch: false, sheet: 'opens' });
  await expect(page.locator('#shareResult')).toHaveText('Copied');
  await expect(page.locator('#shareStatus')).toHaveText('Copied');
  expect(await logged(page, 'copied')).toMatch(RESULT);
  expect(await logged(page, 'shared')).toBeNull();
  await expect(page.locator('#shareResult')).toHaveText('Share');
  await expect(page.locator('#shareStatus')).toBeEmpty();
});

test('on a touch device the share sheet gets everything as text', async ({ page }) => {
  await shareAResult(page, { touch: true, sheet: 'opens' });
  await expect(page.locator('html')).toHaveAttribute('data-shared');
  expect(await logged(page, 'shared')).toEqual({ text: expect.stringMatching(RESULT) });
  expect(await logged(page, 'copied')).toBeNull();
});

for (const sheet of /** @type {const} */ (['fails', 'missing']))
  test(`a share sheet that ${sheet === 'fails' ? 'fails' : 'is missing'} copies instead`, async ({ page }) => {
    await shareAResult(page, { touch: true, sheet });
    await expect(page.locator('#shareResult')).toHaveText('Copied');
    expect(await logged(page, 'copied')).toMatch(RESULT);
  });

for (const sheet of /** @type {const} */ (['closed', 'busy']))
  test(`a share sheet that is ${sheet === 'closed' ? 'closed' : 'already open'} does nothing`, async ({ page }) => {
    await shareAResult(page, { touch: true, sheet });
    await expect(page.locator('html')).toHaveAttribute('data-shared');
    await expect(page.locator('#shareResult')).toHaveText('Share');
    expect(await logged(page, 'copied')).toBeNull();
  });

for (const width of [320, 360])
  test(`the three buttons sit side by side with their words inside at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await shareAResult(page, { touch: false, sheet: 'opens' });
    const buttons = await page.locator('.results-actions button').evaluateAll((all) =>
      all.map((button) => ({
        top: button.getBoundingClientRect().top,
        fits: button.scrollWidth <= button.clientWidth,
      })),
    );
    expect(buttons).toHaveLength(3);
    expect(new Set(buttons.map(({ top }) => top)).size).toBe(1);
    expect(buttons.every(({ fits }) => fits)).toBe(true);
  });

test('with large text the three buttons wrap and stay inside the window', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await shareAResult(page, { touch: false, sheet: 'opens' });
  await page.addStyleTag({ content: '.results-actions .action { font-size: 24px !important; }' });
  const buttons = await page.locator('.results-actions button').evaluateAll((all) =>
    all.map((button) => {
      const { left, right } = button.getBoundingClientRect();
      return left >= 0 && right <= innerWidth && button.scrollWidth <= button.clientWidth;
    }),
  );
  expect(buttons).toEqual([true, true, true]);
});

test('a page from before the Share button still starts', async ({ page }) => {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:8766(?:\/|$))/, (route) => route.abort());
  await page.route('/', async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({ response, body: html.replace(/<button[^>]*id="shareResult"[\s\S]*?<\/button>/, '') });
  });
  await page.goto('/');
  await expect(page.locator('.square-55d63').first()).toBeVisible();
  await expect(page.locator('#shareResult')).toHaveCount(0);
  expect(errors).toEqual([]);
});
