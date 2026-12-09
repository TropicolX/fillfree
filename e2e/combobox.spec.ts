import { expect, test } from './fixtures';
import { contrast, openGallery, settleInView } from './gallery';

for (const theme of ['light', 'dark'] as const) {
  test(`a combo box narrows its list as you type, and picks from the keyboard, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const input = page.getByRole('combobox', { name: 'City' });
    await expect(input).toHaveAccessibleDescription('Type a few letters to find it.');
    expect((await input.locator('..').boundingBox())?.height).toBeGreaterThanOrEqual(44);

    // The list closes if the page scrolls under it, so the field is still before typing starts.
    await settleInView(input);
    await input.pressSequentially('lo');
    const list = page.getByRole('listbox');
    await expect(list.getByRole('option')).toHaveText(['London']);
    // The box around the input shows the field's ring while it has focus.
    const ring = await input
      .locator('..')
      .evaluate(
        (element) =>
          `${getComputedStyle(element).outlineStyle} ${getComputedStyle(element).outlineWidth}`,
      );
    expect(ring).toBe('solid 2px');
    // Only the box: the input inside draws no ring of its own.
    expect(await input.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('none');
    // The list is as wide as the box, under its left edge.
    const [box, panel] = await Promise.all([
      input.locator('..').boundingBox(),
      list.locator('..').boundingBox(),
    ]);
    expect(Math.abs((panel?.width ?? 0) - (box?.width ?? 0))).toBeLessThan(1);
    expect(Math.abs((panel?.x ?? 0) - (box?.x ?? 0))).toBeLessThan(1);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(input).toHaveValue('London');
    await expect(list).toBeHidden();
  });

  test(`an invalid combo box says why, with the error border, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const input = page.getByRole('combobox', { name: 'School' });
    const reason = 'Pick your school from the list, or choose “Other”.';
    await expect(input).toHaveAccessibleDescription(reason);
    const [border, errorText] = await Promise.all([
      input.locator('..').evaluate((element) => getComputedStyle(element).borderTopColor),
      page.getByText(reason).evaluate((element) => getComputedStyle(element).color),
    ]);
    expect(border).toBe(errorText);
  });

  test(`a combo box says so when nothing matches, ${theme}`, async ({ page, extensionId }) => {
    await openGallery(page, extensionId, theme);
    const input = page.getByRole('combobox', { name: 'City' });
    await settleInView(input);
    await input.pressSequentially('xyz');
    const empty = page.getByText('Nothing matches.');
    await expect(empty).toBeVisible();
    const { color, fill } = await empty.evaluate((element) => ({
      color: getComputedStyle(element).color,
      fill: getComputedStyle(element.closest('[data-trigger]') ?? document.body).backgroundColor,
    }));
    expect(contrast(color, fill)).toBeGreaterThanOrEqual(4.5);
  });
}
