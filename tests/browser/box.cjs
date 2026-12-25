/**
 * The element's place on screen; fails when it isn't rendered.
 * @param {import('@playwright/test').Locator} locator
 */
async function boxOf(locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${locator.toString()} is not rendered`);
  return box;
}

/** @param {import('@playwright/test').Locator} locator */
async function centerOf(locator) {
  const { x, y, width, height } = await boxOf(locator);
  return { x: x + width / 2, y: y + height / 2 };
}

module.exports = { boxOf, centerOf };
