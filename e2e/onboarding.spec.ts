import { expect, test } from './fixtures';
import { spills } from './gallery';

/** Onboarding's page (SPEC 4.1): one panel on the canvas, at every width the dashboard takes. */

for (const width of [1024, 2560]) {
  test(`onboarding's page holds its panel at ${String(width)}px, and says when a step isn't there`, async ({
    page,
    extensionId,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/nowhere`);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText("This step isn't here.");
    await expect(page.getByRole('banner').getByText('fillfree', { exact: true })).toBeVisible();
    // Measured in its own fonts, which swap in once loaded.
    await page.evaluate(() => document.fonts.ready);
    expect(await spills(page.locator('body'))).toEqual([]);
    const panel = await page.getByRole('main').boundingBox();
    // Centred, at the sheet's width.
    expect(Math.abs((panel?.x ?? 0) * 2 + (panel?.width ?? 0) - width)).toBeLessThan(2);
    expect(panel?.width).toBe(600);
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
