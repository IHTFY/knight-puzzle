const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:8766(?:\/|$))/, (route) => route.abort());
});

// Landscape phones: the Split explanation is taller than the space above or below its header.
for (const viewport of [
  { width: 667, height: 375 },
  { width: 568, height: 320 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ hasTouch: true, isMobile: true, viewport });

    test('the first tap on the Split info button keeps its explanation open', async ({ page }) => {
      await page.goto('/');
      await page.locator('#statsButton').tap();
      await expect(page.locator('#statsPanel')).toBeVisible();
      const split = page.locator('#statsPanel [data-stat-tip="split"]');
      const tip = page.locator('#statTip');

      await split.tap();
      await expect(tip).toBeVisible();
      // The explanation never sits over its own button, so the tap's click lands on the button.
      const button = await split.boundingBox();
      const box = await tip.boundingBox();
      const overlaps =
        box.x < button.x + button.width &&
        box.x + box.width > button.x &&
        box.y < button.y + button.height &&
        box.y + box.height > button.y;
      expect(overlaps).toBe(false);
      await page.waitForTimeout(300);
      await expect(tip).toBeVisible();
      await expect(split).toHaveAttribute('aria-expanded', 'true');
    });
  });
}
