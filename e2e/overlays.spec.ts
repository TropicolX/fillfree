import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery } from './gallery';

const colour = (locator: Locator, property: 'color' | 'backgroundColor') =>
  locator.evaluate((element, name) => getComputedStyle(element)[name], property);

for (const theme of ['light', 'dark'] as const) {
  test(`a dialog takes focus, keeps it, and gives it back when it closes, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const trigger = page.getByRole('button', { name: 'save an answer' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'save this answer?' });
    await expect(dialog).toBeVisible();

    // Focus stays inside, however far the user tabs.
    for (let press = 0; press < 5; press++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(
        true,
      );
    }

    // The scrim is the theme's, and the words read on the panel.
    const scrim = await page.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.backgroundColor = 'var(--scrim)';
      document.body.append(probe);
      const value = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return value;
    });
    expect(await colour(dialog.locator('../..'), 'backgroundColor')).toBe(scrim);
    // It dims the page without tinting it: a near-black with no hue of its own, so the highlighter
    // and the check tile keep their colour under it.
    const [red = 0, green = 0, blue = 0] = (scrim.match(/[\d.]+/g) ?? []).map(Number);
    expect(Math.max(red, green, blue), scrim).toBeLessThanOrEqual(16);
    expect(Math.max(red, green, blue) - Math.min(red, green, blue), scrim).toBeLessThanOrEqual(8);
    const panel = await colour(dialog.locator('..'), 'backgroundColor');
    const title = await colour(dialog.getByRole('heading'), 'color');
    const text = await colour(dialog.getByText('fillfree will use it'), 'color');
    expect(contrast(title, panel), 'title').toBeGreaterThanOrEqual(4.5);
    expect(contrast(text, panel), 'text').toBeGreaterThanOrEqual(4.5);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test(`a sheet sits on the bottom edge and closes from its own button, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    await page.getByRole('button', { name: 'review the answers' }).click();
    const sheet = page.getByRole('dialog', { name: 'before you submit' });
    await expect(sheet).toBeVisible();
    // Wait for it to finish rising, then check it meets the bottom of the window.
    await expect
      .poll(async () => {
        const box = await sheet.locator('..').boundingBox();
        return Math.round((box?.y ?? 0) + (box?.height ?? 0));
      })
      .toBe(page.viewportSize()?.height);

    await sheet.getByRole('button', { name: 'Looks right' }).click();
    await expect(sheet).toBeHidden();
  });

  test(`with reduced motion, a dialog only fades, ${theme}`, async ({ page, extensionId }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGallery(page, extensionId, theme);
    await page.getByRole('button', { name: 'save an answer' }).click();
    const panel = page.getByRole('dialog', { name: 'save this answer?' }).locator('..');

    expect(await panel.evaluate((element) => getComputedStyle(element).transitionProperty)).toBe(
      'opacity',
    );
  });
}
