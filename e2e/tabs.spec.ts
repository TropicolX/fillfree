import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery, pressed } from './gallery';

const colours = (locator: Locator) =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return { color: style.color, fill: style.backgroundColor, outline: style.outlineColor };
  });

for (const theme of ['light', 'dark'] as const) {
  test(`tabs move with the arrow keys, and the selected one is ink on the highlighter, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const list = page.getByRole('tablist', { name: 'Your profile' });
    const tabs = list.getByRole('tab');
    await expect(tabs).toHaveText(['Details', 'Answers', 'History']);
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');

    await tabs.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel')).toHaveText('12 saved answers, 4 of them sensitive.');

    // Tab moves on to the panel, and its ring shows where focus went.
    await page.keyboard.press('Tab');
    const ring = await page
      .getByRole('tabpanel')
      .evaluate(
        (element) =>
          `${getComputedStyle(element).outlineStyle} ${getComputedStyle(element).outlineWidth}`,
      );
    expect(ring).toBe('solid 2px');

    // The fill fades in over 120ms, so the contrast is read once it settles.
    const panel = (await colours(page.getByRole('region', { name: 'Tabs and segments' }))).fill;
    const settled = (pill: Locator, ground?: string) =>
      expect.poll(async () => {
        const { color, fill } = await colours(pill);
        return contrast(color, ground ?? fill);
      });
    await settled(tabs.nth(1)).toBeGreaterThanOrEqual(4.5);
    await settled(tabs.first(), panel).toBeGreaterThanOrEqual(4.5);
    for (const tab of await tabs.all()) {
      expect((await tab.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  });

  test(`a segmented control is a radio group: Tab lands on the choice, arrows choose, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const group = page.getByRole('radiogroup', { name: 'Theme' });
    await expect(group.getByRole('radio', { name: 'System' })).toBeChecked();

    // Tab in from the tab panel before it: focus lands on the chosen option.
    await page.getByRole('tabpanel').focus();
    await page.keyboard.press('Tab');
    await expect(group.getByRole('radio', { name: 'System' })).toBeFocused();

    await page.keyboard.press('ArrowLeft');
    await expect(group.getByRole('radio', { name: 'dark' })).toBeChecked();
    await expect(pressed(page)).toHaveText('pressed: segment dark');

    // The pill shows the ring, and the chosen one reads on the highlighter.
    const dark = group.locator('label').filter({ hasText: 'dark' });
    await expect
      .poll(async () => {
        const { color, fill } = await colours(dark);
        return contrast(color, fill);
      })
      .toBeGreaterThanOrEqual(4.5);
    expect((await colours(dark)).outline).not.toBe('rgba(0, 0, 0, 0)');
    expect((await dark.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  });
}
