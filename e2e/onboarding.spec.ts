import { expect, test } from './fixtures';
import { spills } from './gallery';
import { ownPaper, settled } from './onboarding-steps';

/** Onboarding's page (SPEC 4.1): one lit wall, at every width the dashboard takes. */

for (const width of [1024, 2560]) {
  test(`onboarding's page fits at ${String(width)}px, and says when a step isn't there`, async ({
    page,
    extensionId,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/nowhere`);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('that step isn’t here.');
    await expect(page.getByText('The dashboard has everything.', { exact: false })).toBeVisible();
    await expect(page.getByRole('banner').getByText('fillfree', { exact: true })).toBeVisible();
    // Measured in its own fonts, which swap in once loaded.
    await settled(page);
    expect(await spills(page.locator('body'))).toEqual([]);
    // Its words at the left and their paper at the right, as every step has them.
    const words = await page.getByRole('heading', { level: 1 }).boundingBox();
    const paper = await ownPaper(page).boundingBox();
    if (words === null || paper === null) throw new Error('Not on the page');
    expect(paper.x).toBeGreaterThanOrEqual(words.x + words.width);
    expect(paper.x + paper.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('onboarding follows the theme from its first paint', async ({ page, extensionId }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html`);

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('an address with no step leads to the dashboard', async ({ page, extensionId, context }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/nowhere`);
  const tabs = context.pages().length;
  await page.getByRole('button', { name: 'Open the dashboard' }).click();

  // In the same tab: onboarding hands over to the dashboard rather than opening another.
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/dashboard.html`);
  expect(context.pages()).toHaveLength(tabs);
});
