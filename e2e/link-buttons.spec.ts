import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { openGallery, settleInView } from './gallery';
import { settled, storedSetting } from './onboarding-steps';

/** A link button's look: its colour, its underline, and whether a veil is drawn over it. */
const look = (button: Locator) =>
  button.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      color: style.color,
      underline: style.textDecorationThickness,
      veil: getComputedStyle(element, '::after').display,
      fill: style.backgroundColor,
    };
  });

for (const theme of ['light', 'dark'] as const) {
  test(`a link button answers the pointer with its words, never a grey pill, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const link = page.getByRole('button', { name: 'Skip for now', exact: true });
    await settleInView(link);
    const resting = await look(link);
    await link.hover();
    const hovered = await look(link);

    expect(hovered.veil).toBe('none');
    expect(hovered.fill).toBe('rgba(0, 0, 0, 0)');
    expect(hovered.color).not.toBe(resting.color);
    expect(hovered.underline).toBe('2px');

    // On the brand ground the words are white already: only the underline changes.
    const brand = page.getByRole('button', { name: 'restore a backup', exact: true });
    await settleInView(brand);
    const brandResting = await look(brand);
    await brand.hover();
    const brandHovered = await look(brand);
    expect(brandHovered.veil).toBe('none');
    expect(brandHovered.color).toBe(brandResting.color);
    expect(brandHovered.underline).toBe('2px');
  });
}

/** On the resume step, a file that won't open: its "Report it" is a link in a line of text. */
async function refused(page: Page) {
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 and nothing else'),
    });
  const report = page.getByRole('link', { name: 'Report it' });
  await expect(report).toBeVisible();
  return report;
}

test('text links and a card note answer the pointer too: their underline thickens', async ({
  page,
  extensionId,
}) => {
  const thickness = (target: Locator) =>
    target.evaluate((element) => getComputedStyle(element).textDecorationThickness);

  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  const report = await refused(page);
  const resting = await thickness(report);
  await report.hover();
  expect(await thickness(report)).toBe('2px');
  expect(resting).not.toBe('2px');

  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  const more = page
    .getByRole('group', { name: 'Not paying?' })
    .getByRole('button', { name: 'How this works' });
  expect(await thickness(more)).not.toBe('2px');
  await more.hover();
  expect(await thickness(more)).toBe('2px');
  // Open, it stays thick once the pointer has gone.
  await more.click();
  await page.mouse.move(0, 0);
  expect(await thickness(more)).toBe('2px');
});

/** How focus is drawn on it: its box's height, its outline, corners, fill, ink and underline. */
const ring = (target: Locator) =>
  target.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      outline: `${style.outlineStyle} ${style.outlineColor}`,
      corners: style.borderRadius,
      height: element.getBoundingClientRect().height,
      fill: style.backgroundColor,
      ink: style.color,
      underline: style.textDecorationLine,
    };
  });

/** The highlighter, and the ink on it. */
const HIGHLIGHTER = 'rgb(255, 228, 92)';
const INK = 'rgb(14, 15, 26)';

/** Focus from the keyboard, as someone tabbing would, so the ring shows. */
const tabTo = async (page: Page, target: Locator) => {
  await target.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(target).toBeFocused();
};

/**
 * A link standing alone keeps its 44px target, with a ring of no colour, and only its words are
 * highlighted, the underline gone for the ink bar under them.
 */
const marksItsWords = async (link: Locator) => {
  const target = await ring(link);
  expect(target.outline).toBe('solid rgba(0, 0, 0, 0)');
  expect(target.height).toBe(44);
  expect(target.underline).toBe('none');
  const words = await ring(link.locator('[data-words]'));
  expect(words.fill).toBe(HIGHLIGHTER);
  expect(words.ink).toBe(INK);
  expect(words.corners).toBe('3px');
  expect(words.height).toBeLessThan(32);
};

test("every link's focus is its words highlighted, with small corners, and moves nothing", async ({
  page,
  extensionId,
}) => {
  const at = async (step: string) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/${step}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    // Kept as the step they're on, which the dashboard goes by: gone before that, it's the last one.
    await expect.poll(() => storedSetting(page, 'onboardingStep')).toBe(step);
    // Measured in its own fonts, which swap in once loaded, once what rises in has stopped.
    await settled(page);
  };

  await at('ai');
  const skip = page.getByRole('button', { name: 'Skip setup' });
  await tabTo(page, skip);
  await marksItsWords(skip);

  // A link in a line of text is highlighted itself, with the same corners, and focusing it moves
  // nothing: not the line, not what's below it.
  await at('resume');
  const report = await refused(page);
  await settled(page);
  const below = page.getByRole('button', { name: 'Go on without it' });
  const [before, line] = [await below.boundingBox(), await report.boundingBox()];
  await tabTo(page, report);
  const inLine = await ring(report);
  expect(inLine).toMatchObject({ corners: '3px', fill: HIGHLIGHTER, ink: INK, underline: 'none' });
  expect(await report.boundingBox()).toEqual(line);
  expect(await below.boundingBox()).toEqual(before);

  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
  // "Finish setting up"'s steps after the next one are links in a line, highlighted themselves.
  const finish = page.getByRole('region', { name: 'Finish setting up' });
  await expect(finish).toBeVisible();
  await settled(page);
  const yourAi = finish.getByRole('link', { name: 'Your AI', exact: true });
  await tabTo(page, yourAi);
  expect(await ring(yourAi)).toMatchObject({
    corners: '3px',
    fill: HIGHLIGHTER,
    ink: INK,
    underline: 'none',
  });
});
