import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery, pressed, spills } from './gallery';

/** An element's text colour and size, background and edge, as computed. */
const style = (locator: Locator) =>
  locator.evaluate((element) => {
    const computed = getComputedStyle(element);
    return {
      color: computed.color,
      size: computed.fontSize,
      fill: computed.backgroundColor,
      edgeStyle: computed.borderTopStyle,
    };
  });

/** The page's own background, behind a card that has none. */
const pageFill = (locator: Locator) =>
  locator.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** A connect card in the gallery, by its title. */
const card = (scope: Locator, title: string) => scope.getByRole('group', { name: title });

for (const theme of ['light', 'dark'] as const) {
  test(`an open card has its words, then its button beside them, and acts, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const open = card(page.getByRole('region', { name: 'Connect cards' }), 'Paying for ChatGPT?');
    const drawn = await style(open);
    const line = await style(open.getByText(/^Use your Plus or Pro plan/));
    expect(contrast(line.color, drawn.fill), 'line').toBeGreaterThanOrEqual(4.5);
    await open.getByRole('button', { name: 'Connect your plan' }).click();
    await expect(pressed(page)).toHaveText('pressed: connect your plan');
  });

  test(`a connected card says so on the highlighter, and how it's in use, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const cards = page.getByRole('region', { name: 'Connect cards' });
    const connected = card(cards, 'Free AI with OpenRouter');

    // Read aloud as words, with a space the flex gap alone wouldn't give.
    await expect(connected.getByRole('paragraph').filter({ hasText: 'using' })).toHaveText(
      'Connected using its free models',
    );
    await expect(connected.getByRole('button')).toHaveCount(0);

    const drawn = await style(connected);
    const inUse = await style(connected.getByText('using its free models'));
    const line = await style(connected.getByText('Free models may keep what you send.'));
    expect(contrast(inUse.color, drawn.fill), 'in use').toBeGreaterThanOrEqual(4.5);
    expect(contrast(line.color, drawn.fill), 'line').toBeGreaterThanOrEqual(4.5);
    // How it's in use is said in the text's colour: the link's is for what can be pressed.
    expect(inUse.color).toBe((await style(connected.getByRole('heading'))).color);
  });

  test(`a card this device can't use is dashed, says why, and offers nothing, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const cards = page.getByRole('region', { name: 'Connect cards' });
    const unavailable = card(cards, 'Chrome’s built-in AI');

    await expect(unavailable).toContainText(
      'This computer can’t run it. fillfree checked for you.',
    );
    await expect(unavailable.getByRole('button')).toHaveCount(0);
    const drawn = await style(unavailable);
    expect(drawn.edgeStyle).toBe('dashed');
    expect(drawn.fill).toBe('rgba(0, 0, 0, 0)');
    const behind = await pageFill(unavailable);
    const title = await style(unavailable.getByRole('heading'));
    const line = await style(unavailable.getByText(/^This computer can’t run it/));
    expect(contrast(title.color, behind), 'title').toBeGreaterThanOrEqual(4.5);
    expect(contrast(line.color, behind), 'line').toBeGreaterThanOrEqual(4.5);
  });
}

test('connect cards keep their words and buttons inside them in a narrow window', async ({
  page,
  extensionId,
}) => {
  // The gallery's padding leaves each card 320px, about what setup gives one in a 400px window.
  await page.setViewportSize({ width: 400, height: 900 });
  await openGallery(page, extensionId, 'light');
  const cards = page.getByRole('region', { name: 'Connect cards' });

  expect(await spills(cards)).toEqual([]);
  // A button keeps its own width, so its words and any logo are never squeezed.
  const free = card(cards, 'A free Gemini key');
  const [box, room] = await Promise.all([
    free.getByRole('button').boundingBox(),
    free.boundingBox(),
  ]);
  expect(box?.width ?? 0).toBeLessThan((room?.width ?? 0) - 40);
});
