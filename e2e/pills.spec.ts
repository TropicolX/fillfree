import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery, pressed } from './gallery';

/** Pill answers (src/ui/components/Pills.tsx): "answer once"'s choices, picked by press or number. */

const colours = (locator: Locator) =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return { color: style.color, fill: style.backgroundColor };
  });

for (const theme of ['light', 'dark'] as const) {
  test(`a pill answer is picked by pressing it or its number, and shows it filled, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const group = page.getByRole('group', { name: 'When could you start?' });
    const pills = group.getByRole('button');
    await expect(pills).toHaveText(['1Right away', '2In two weeks', '3In a month', '4Pick a date']);
    // Each says the number that picks it, as screen readers read it.
    await expect(pills.nth(2)).toHaveAccessibleName('In a month');
    await expect(pills.nth(2)).toHaveAttribute('aria-keyshortcuts', '3');

    await pills.nth(2).click();
    await expect(pressed(page)).toHaveText('pressed: pill month');
    await expect(pills.nth(2)).toHaveAttribute('data-picked', 'true');
    const picked = await colours(pills.nth(2));
    expect(contrast(picked.color, picked.fill)).toBeGreaterThanOrEqual(4.5);

    await page.keyboard.press('1');
    await expect(pressed(page)).toHaveText('pressed: pill now');
    await expect(pills.nth(0)).toHaveAttribute('data-picked', 'true');
    await expect(pills.nth(2)).not.toHaveAttribute('data-picked');
    // A number past the last pill picks nothing.
    await page.keyboard.press('7');
    await expect(pressed(page)).toHaveText('pressed: pill now');

    const plain = await colours(pills.nth(1));
    expect(contrast(plain.color, plain.fill)).toBeGreaterThanOrEqual(4.5);
    for (const pill of await pills.all()) {
      expect((await pill.boundingBox())?.height).toBeGreaterThanOrEqual(56);
    }
  });
}

test('a number typed into a field picks no pill', async ({ page, extensionId }) => {
  await openGallery(page, extensionId, 'light');
  const field = page.getByRole('textbox').first();
  await field.focus();
  await page.keyboard.press('2');
  await expect(field).toHaveValue(/2$/);
  await expect(pressed(page)).toHaveText('pressed: nothing yet');
});

test('pill answers stack one a row on a narrow window', async ({ page, extensionId }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openGallery(page, extensionId, 'light');
  const pills = page.getByRole('group', { name: 'When could you start?' }).getByRole('button');
  const [first, second] = [await pills.nth(0).boundingBox(), await pills.nth(1).boundingBox()];
  expect(second?.x).toBe(first?.x);
  expect(second?.y).toBeGreaterThan((first?.y ?? 0) + (first?.height ?? 0) - 1);
});

test('a number pressed in an open dialog or menu picks no pill behind it', async ({
  page,
  extensionId,
}) => {
  // Picking is final, so a key meant for an overlay mustn't answer a card.
  await openGallery(page, extensionId, 'light');
  await page.getByRole('button', { name: 'Save an answer' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save this answer?' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('2');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Job actions' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('3');
  await page.keyboard.press('Escape');

  const pills = page.getByRole('group', { name: 'When could you start?' }).getByRole('button');
  for (const pill of await pills.all()) await expect(pill).not.toHaveAttribute('data-picked');
});
