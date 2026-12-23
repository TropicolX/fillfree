import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { spills } from './gallery';
import { putSetting } from './onboarding-steps';
import { PRESSABLE_ICON, pressIcon } from './toolbar';

/** Opens the side panel's page in a tab, at a side panel's width, and waits for it. */
const open = async (page: Page, extensionId: string, width: number) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
};

test.describe('the toolbar icon', () => {
  test.use({ browserArgs: PRESSABLE_ICON });

  test('opens the side panel in Chrome', async ({ context, page, extensionId, serviceWorker }) => {
    const NEWS = 'https://news.harbourline.example/today';
    await page.route('https://news.harbourline.example/**', (route) =>
      route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>Ferries run late</h1>' }),
    );
    await page.goto(NEWS);
    const panels = () =>
      serviceWorker.evaluate(
        async () =>
          (
            await chrome.runtime.getContexts({
              contextTypes: [chrome.runtime.ContextType.SIDE_PANEL],
            })
          ).length,
      );
    expect(await panels()).toBe(0);

    await pressIcon(context, extensionId, NEWS);

    await expect.poll(panels).toBe(1);
  });
});

for (const width of [320, 600]) {
  test(`the side panel's shell works at ${String(width)}px`, async ({ page, extensionId }) => {
    await open(page, extensionId, width);
    const header = page.getByRole('banner');
    await expect(header.getByText('fillfree', { exact: true })).toBeVisible();
    // Its target at least 44px tall, however tall it's drawn (in the header, 36px).
    const dashboard = header.getByRole('button', { name: 'Dashboard' });
    const target = await dashboard.evaluate((button) => {
      const drawn = button.getBoundingClientRect();
      const middle = drawn.left + drawn.width / 2;
      const hits: number[] = [];
      for (let y = drawn.top - 10; y <= drawn.bottom + 10; y += 0.5) {
        if (button.contains(document.elementFromPoint(middle, y))) hits.push(y);
      }
      return (hits.at(-1) ?? 0) - (hits[0] ?? 0);
    });
    expect(target).toBeGreaterThanOrEqual(44);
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

test('once a form has been filled from the panel, its opening card is its line alone', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId, 400);
  const sentence = page.getByText('On a job page, fillfree reads the form when you ask');
  await expect(sentence).toBeVisible();
  // The use kept as the panel keeps it (DESIGN 7, "The panel's opening card, once used").
  await putSetting(page, 'formUsed', true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
  await expect(sentence).toHaveCount(0);
  await expect(page.getByText('To save a job from any site,')).toHaveCount(0);
});
