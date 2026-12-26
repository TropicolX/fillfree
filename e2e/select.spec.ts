import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery } from './gallery';

const colours = (locator: Locator) =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return { color: style.color, fill: style.backgroundColor, weight: style.fontWeight };
  });

for (const theme of ['light', 'dark'] as const) {
  test(`a select chooses from the keyboard, at its field's width, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const trigger = page.getByRole('button', { name: /Notice period/ });
    await expect(trigger).toHaveText('Choose one');
    expect((await trigger.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(trigger).toHaveAccessibleDescription('The form’s own choices, in its own words.');

    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    const list = page.getByRole('listbox');
    await expect(list.getByRole('option')).toHaveText([
      'Immediately',
      '2 weeks',
      '1 month',
      '2 months or more',
    ]);
    // The list is as wide as its field.
    const [field, panel] = await Promise.all([
      trigger.boundingBox(),
      list.locator('..').boundingBox(),
    ]);
    expect(Math.abs((panel?.width ?? 0) - (field?.width ?? 0))).toBeLessThan(1);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(list).toBeHidden();
    await expect(trigger).toHaveText('2 weeks');
    await expect(trigger).toBeFocused();

    // Reopened, the chosen option is selected, bold, and its words read on the list.
    await page.keyboard.press('ArrowDown');
    const chosen = list.getByRole('option', { name: '2 weeks' });
    await expect(chosen).toHaveAttribute('aria-selected', 'true');
    const { color, fill, weight } = await colours(chosen);
    expect(weight).toBe('700');
    const ground = fill === 'rgba(0, 0, 0, 0)' ? (await colours(list.locator('..'))).fill : fill;
    expect(contrast(color, ground)).toBeGreaterThanOrEqual(4.5);
    for (const option of await list.getByRole('option').all()) {
      expect(Math.round((await option.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
  });

  test(`a long list scrolls after seven options and a half, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    // A tall window with the field near its top, so the list has room to grow past its cap.
    await page.setViewportSize({ width: 720, height: 1400 });
    await openGallery(page, extensionId, theme);
    const trigger = page.getByRole('button', { name: /Years of experience/ });
    await trigger.evaluate((element) => {
      element.scrollIntoView({ block: 'start' });
    });
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    const list = page.getByRole('listbox');
    await expect(list.getByRole('option')).toHaveCount(12);

    // Its eighth is cut in half, which says there are more.
    const eighth = await list.getByRole('option').nth(7).boundingBox();
    const box = await list.boundingBox();
    if (eighth === null || box === null) throw new Error('No list.');
    expect((box.y + box.height - eighth.y) / eighth.height).toBeCloseTo(0.5, 1);
    // The list scrolls inside its panel, to its last option.
    expect(await list.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
      true,
    );
    await page.keyboard.press('End');
    await expect(list.getByRole('option').last()).toBeInViewport({ ratio: 1 });
  });

  test(`a select with an error says so beside it, with an icon, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const trigger = page.getByRole('button', { name: /How did you hear about this job/ });
    await expect(trigger).toHaveAccessibleDescription('Pick one, so the form can go on.');
    const message = page.getByText('Pick one, so the form can go on.');
    await expect(message.locator('svg')).toHaveAttribute('aria-hidden', 'true');

    // The field's border turns the error colour, as an invalid text field's does.
    const [border, errorText] = await Promise.all([
      trigger.evaluate((element) => getComputedStyle(element).borderTopColor),
      message.evaluate((element) => getComputedStyle(element).color),
    ]);
    expect(border).toBe(errorText);
  });
}
