import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { spills } from './gallery';

/** Opens the side panel's page in a tab, at a side panel's width, and waits for it. */
const open = async (page: Page, extensionId: string, width: number) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
};

test('the toolbar icon opens the side panel in Chrome', async ({ serviceWorker }) => {
  const behavior = await serviceWorker.evaluate(() => chrome.sidePanel.getPanelBehavior());
  expect(behavior.openPanelOnActionClick).toBe(true);
});

for (const width of [320, 600]) {
  test(`the side panel's shell works at ${String(width)}px`, async ({ page, extensionId }) => {
    await open(page, extensionId, width);
    const header = page.getByRole('banner');
    await expect(header.getByText('fillfree', { exact: true })).toBeVisible();
    const dashboard = header.getByRole('button', { name: 'Dashboard' });
    expect((await dashboard.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    // The empty state fills the panel between its 16px gutters, at every width.
    const empty = await page.getByRole('region', { name: 'open a job to start.' }).boundingBox();
    expect(empty).toMatchObject({ x: 16, width: width - 32 });
    expect(await spills(page.locator('body'))).toEqual([]);
  });
}

test('the side panel opens the dashboard in a tab', async ({ page, extensionId, context }) => {
  await open(page, extensionId, 380);
  const opened = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Dashboard' }).click();
  const dashboard = await opened;
  await dashboard.waitForLoadState();
  expect(dashboard.url()).toBe(`chrome-extension://${extensionId}/dashboard.html`);
});
