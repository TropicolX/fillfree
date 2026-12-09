import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery, pressed, settleInView } from './gallery';

const colours = (locator: Locator) =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return { color: style.color, fill: style.backgroundColor };
  });

for (const theme of ['light', 'dark'] as const) {
  test(`a menu works from the keyboard and gives focus back, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const trigger = page.getByRole('button', { name: 'Job actions' });
    await trigger.focus();
    await page.keyboard.press('Enter');

    const menu = page.getByRole('menu', { name: 'Job actions' });
    await expect(menu).toBeVisible();
    const items = menu.getByRole('menuitem');
    await expect(items).toHaveText(['Save the job', 'Open the posting', 'Hide jobs like this']);
    for (const item of await items.all()) {
      // Rounded: mid-entrance the box can measure a hair under its 44px.
      expect(Math.round((await item.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }

    // The focused item takes the selection fill, and its words read on it.
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();
    const item = await colours(items.nth(1));
    expect(contrast(item.color, item.fill)).toBeGreaterThanOrEqual(4.5);

    await page.keyboard.press('Enter');
    await expect(pressed(page)).toHaveText('pressed: menu open');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test(`a tooltip shows on keyboard focus and describes its control, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const control = page.getByRole('button', { name: 'Copy answer' });
    // A tooltip closes when the page scrolls, as it should, so the row is still before focus
    // arrives. Then Tab onto it, so the focus counts as keyboard focus.
    const before = page.getByRole('button', { name: 'Job actions' });
    await settleInView(before);
    await before.focus();
    await page.keyboard.press('Tab');
    await expect(control).toBeFocused();

    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toHaveText('Copies it, to paste into the form yourself.');
    await expect(control).toHaveAccessibleDescription(
      'Copies it, to paste into the form yourself.',
    );
    const { color, fill } = await colours(tooltip);
    expect(contrast(color, fill)).toBeGreaterThanOrEqual(4.5);
  });
}
