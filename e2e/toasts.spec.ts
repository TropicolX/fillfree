import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery, pressed } from './gallery';

const colours = (locator: Locator) =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return { color: style.color, fill: style.backgroundColor };
  });

for (const theme of ['light', 'dark'] as const) {
  test(`a toast says what happened, bottom centre, and closes by itself, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await page.clock.install();
    await openGallery(page, extensionId, theme);
    await page.getByRole('button', { name: 'Save this job' }).click();

    const region = page.getByRole('region', { name: 'notifications' });
    const toast = region.getByText('Job saved.');
    await expect(toast).toBeVisible();
    const pill = region.locator('[data-surface="inverse"]');
    const { color, fill } = await colours(pill);
    expect(contrast(color, fill)).toBeGreaterThanOrEqual(4.5);

    // Bottom centre, clear of the edge.
    const box = await pill.boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - width / 2)).toBeLessThan(1);
    expect(box?.height).toBeGreaterThanOrEqual(44);

    await page.clock.runFor(5_500);
    await expect(toast).toBeHidden();
  });

  test(`the toast region shows a ring when focus lands on it, hugging its toast, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    await page.getByRole('button', { name: 'Save this job' }).click();
    const region = page.getByRole('region', { name: 'notifications' });
    await expect(region.getByText('Job saved.')).toBeVisible();

    // React Aria sends focus here (by F6, or when a toast closes); after a key, it's keyboard focus.
    await page.keyboard.press('Shift');
    await region.evaluate((element) => {
      element.focus();
    });
    const ring = await region.evaluate((element) => {
      const style = getComputedStyle(element);
      return `${style.outlineStyle} ${style.outlineWidth}`;
    });
    expect(ring).toBe('solid 2px');
    const [area, pill] = await Promise.all([
      region.boundingBox(),
      region.locator('[data-surface="inverse"]').boundingBox(),
    ]);
    expect(Math.abs((area?.width ?? 0) - (pill?.width ?? 0))).toBeLessThan(1);
  });

  test(`a toast in a narrow side panel keeps to one line, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await page.setViewportSize({ width: 400, height: 700 });
    await openGallery(page, extensionId, theme);
    await page.getByRole('button', { name: 'Delete the note' }).click();
    const pill = page
      .getByRole('region', { name: 'notifications' })
      .locator('[data-surface="inverse"]');
    await expect(pill).toBeVisible();
    // Measured once it has risen into place: mid-animation, its box can be a fraction of a pixel off.
    await pill.evaluate((toast) =>
      Promise.all(toast.getAnimations({ subtree: true }).map((animation) => animation.finished)),
    );

    // Room for the whole width less the gutters, so "Note deleted." and its buttons stay on one line.
    expect(Math.round((await pill.boundingBox())?.height ?? Infinity)).toBeLessThanOrEqual(56);
  });

  test(`a new toast replaces the one showing, and the old one doesn't come back, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const region = page.getByRole('region', { name: 'notifications' });
    await page.getByRole('button', { name: 'Delete the note' }).click();
    await expect(region.getByText('Note deleted.')).toBeVisible();
    await page.getByRole('button', { name: 'Save this job' }).click();
    await expect(region.getByText('Job saved.')).toBeVisible();
    await expect(region.getByText('Note deleted.')).toBeHidden();

    await region.getByRole('button', { name: 'Dismiss' }).click();
    await expect(region.getByText('Job saved.')).toBeHidden();
    // The undo it replaced stays gone, rather than coming back on a fresh timer.
    await expect(region.getByText('Note deleted.')).toBeHidden();
  });

  test(`a toast that can be undone offers undo, and dismisses from the keyboard, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const trigger = page.getByRole('button', { name: 'Delete the note' });
    await trigger.click();
    const region = page.getByRole('region', { name: 'notifications' });
    await region.getByRole('button', { name: 'Undo' }).click();
    await expect(pressed(page)).toHaveText('pressed: undo');
    await expect(region.getByText('Note deleted.')).toBeHidden();

    // Again, and this time dismiss it with the keyboard; its ring shows on the inverted pill.
    await trigger.click();
    const dismiss = region.getByRole('button', { name: 'Dismiss' });
    await dismiss.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(dismiss).toBeFocused();
    const ring = await dismiss.evaluate((element) => getComputedStyle(element).outlineColor);
    const pill = await colours(region.locator('[data-surface="inverse"]'));
    expect(contrast(ring, pill.fill)).toBeGreaterThanOrEqual(3);
    await page.keyboard.press('Enter');
    await expect(region.getByText('Note deleted.')).toBeHidden();
  });
}
