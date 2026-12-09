import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery } from './gallery';

/** Computed text colour of an element (or one of its pseudo-elements) and its panel's background. */
async function colours(element: Locator, pseudo?: '::placeholder') {
  return element.evaluate((node, which) => {
    const panel = node.closest('section') ?? document.body;
    return {
      color: getComputedStyle(node, which).color,
      background: getComputedStyle(node).backgroundColor,
      panel: getComputedStyle(panel).backgroundColor,
    };
  }, pseudo);
}

for (const theme of ['light', 'dark'] as const) {
  test(`text fields carry their label, help and error, ${theme}`, async ({ page, extensionId }) => {
    await openGallery(page, extensionId, theme);
    const email = page.getByLabel('Email');
    const phone = page.getByLabel('Phone');

    await expect(email).toHaveAccessibleDescription('Only ever used on application forms.');
    await expect(phone).toHaveAttribute('aria-invalid', 'true');
    await expect(phone).toHaveAccessibleDescription('Use only digits, spaces and a plus sign.');
    await expect(page.getByLabel('Employer')).toBeDisabled();
    expect(await page.getByLabel('Why Parcel?').evaluate((node) => node.tagName)).toBe('TEXTAREA');
    await email.fill('ada@example.com');
    await expect(email).toHaveValue('ada@example.com');
    expect((await email.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    // Typed text, placeholders, help and errors all read at AA.
    const typed = await colours(phone);
    const placeholder = await colours(page.getByLabel('Why Parcel?'), '::placeholder');
    const help = await colours(page.getByText('Only ever used on application forms.'));
    const error = await colours(page.getByText('Use only digits, spaces and a plus sign.'));
    expect(contrast(typed.color, typed.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(placeholder.color, placeholder.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(help.color, help.panel)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(error.color, error.panel)).toBeGreaterThanOrEqual(4.5);
  });
}

test("keeps React Aria's own validation, and shows its message in place of the help", async ({
  page,
  extensionId,
}) => {
  await openGallery(page, extensionId, 'light');
  const name = page.getByLabel('Full name');
  await expect(name).toHaveAccessibleDescription('As it appears on your passport.');

  await name.fill('Alex');
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAccessibleDescription('Add your family name too.');
  await expect(page.getByText('As it appears on your passport.')).toHaveCount(0);

  await name.fill('Alex Rivera');
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAccessibleDescription('As it appears on your passport.');
});

test('checkboxes, radios and switches work by click and keyboard', async ({
  page,
  extensionId,
}) => {
  await openGallery(page, extensionId, 'light');
  const save = page.getByRole('checkbox', { name: 'Save this answer for next time' });
  const yes = page.getByRole('radio', { name: 'Yes' });
  const no = page.getByRole('radio', { name: 'No' });
  const submit = page.getByRole('switch', { name: 'Submit without asking me' });

  await expect(save).toBeChecked();
  await page.getByText('Save this answer for next time').click();
  await expect(save).not.toBeChecked();
  await save.focus();
  await page.keyboard.press('Space');
  await expect(save).toBeChecked();

  await expect(no).toBeChecked();
  await no.focus();
  await page.keyboard.press('ArrowUp');
  await expect(yes).toBeChecked();

  await expect(submit).not.toBeChecked();
  await submit.focus();
  await page.keyboard.press('Space');
  await expect(submit).toBeChecked();

  await expect(page.getByRole('checkbox', { name: 'Use my saved cover letter' })).toBeDisabled();
  await expect(page.getByRole('switch', { name: 'Submit on LinkedIn' })).toBeDisabled();
});

test('each choice is a 44px row, and keyboard focus rings its marker', async ({
  page,
  extensionId,
}) => {
  await openGallery(page, extensionId, 'light');
  for (const name of ['Save this answer for next time', 'Yes', 'Submit without asking me']) {
    const row = page.locator('label', { hasText: name });
    expect((await row.boundingBox())?.height, name).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole('checkbox', { name: 'Save this answer for next time' }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const marker = page
    .locator('label', { hasText: 'Save this answer for next time' })
    .locator('span[aria-hidden="true"]');
  const ring = await marker.evaluate((node) => {
    const style = getComputedStyle(node);
    return `${style.outlineStyle} ${style.outlineWidth} ${style.outlineOffset}`;
  });
  expect(ring).toBe('solid 2px 2px');
});
