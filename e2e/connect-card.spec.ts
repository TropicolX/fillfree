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
      edge: computed.borderTopColor,
      edgeStyle: computed.borderTopStyle,
    };
  });

/** The page's own background, behind a card that has none. */
const pageFill = (locator: Locator) =>
  locator.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** A connect card in the gallery, by its title. */
const card = (scope: Locator, title: string) => scope.getByRole('group', { name: title });

for (const theme of ['light', 'dark'] as const) {
  test(`a connected card shows its check and how it's in use, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const cards = page.getByRole('region', { name: 'Connect cards' });
    const connected = card(cards, 'Free AI with OpenRouter');
    const open = card(cards, 'No AI for now');

    // Read aloud as words, with a space the flex gap alone wouldn't give.
    await expect(connected.getByRole('paragraph').filter({ hasText: 'using' })).toHaveText(
      'Connected using its free models',
    );
    await expect(connected.getByRole('button')).toHaveCount(0);
    await expect(connected.locator('svg')).toHaveCount(1);
    // Its edge is the done colour, where an open card's is a quiet hairline.
    const chosen = await style(connected);
    const plain = await style(open);
    expect(chosen.edge).not.toBe(plain.edge);
    expect(contrast(chosen.edge, chosen.fill), 'edge').toBeGreaterThanOrEqual(3);

    const inUse = await style(connected.getByText('using its free models'));
    const line = await style(connected.getByText(/^Free models with a free OpenRouter account/));
    const note = await style(connected.getByText('Free models may keep what you send.'));
    expect(contrast(inUse.color, chosen.fill), 'in use').toBeGreaterThanOrEqual(4.5);
    expect(contrast(line.color, chosen.fill), 'line').toBeGreaterThanOrEqual(4.5);
    expect(contrast(note.color, chosen.fill), 'note').toBeGreaterThanOrEqual(4.5);
    // How it's in use is said in the text's colour: the link's is for what can be pressed.
    expect(inUse.color).toBe((await style(connected.getByRole('heading'))).color);
    // What happens to what's sent is the card's weightiest fact, so it's no smaller than its line.
    expect(note.size).toBe(line.size);

    await open.getByRole('button', { name: 'Go on without AI' }).click();
    await expect(pressed(page)).toHaveText('pressed: go on without ai');
  });

  test(`a card this device can't use is dashed, says why, and offers nothing, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const cards = page.getByRole('region', { name: 'Connect cards' });
    const unavailable = card(cards, "Chrome's built-in AI");

    await expect(unavailable).toContainText(
      "This computer can't run it. fillfree checked for you.",
    );
    await expect(unavailable.getByRole('button')).toHaveCount(0);
    expect((await style(unavailable)).edgeStyle).toBe('dashed');
    const behind = await pageFill(unavailable);
    const title = await style(unavailable.getByRole('heading'));
    const line = await style(unavailable.getByText(/^This computer can't run it/));
    expect(contrast(title.color, behind), 'title').toBeGreaterThanOrEqual(4.5);
    expect(contrast(line.color, behind), 'line').toBeGreaterThanOrEqual(4.5);
  });

  test(`a quiet card sits on the page with an open card's edge, readable, and acts, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const cards = page.getByRole('region', { name: 'Connect cards' });
    const quiet = card(cards, 'More ways');
    const drawn = await style(quiet);
    // On the page itself, with an open card's solid edge, not dashed as one this device can't use.
    expect(drawn.fill).toBe('rgba(0, 0, 0, 0)');
    expect(drawn.edgeStyle).toBe('solid');
    expect(drawn.edge).toBe((await style(card(cards, 'No AI for now'))).edge);
    const behind = await pageFill(quiet);
    const title = await style(quiet.getByRole('heading'));
    const line = await style(quiet.getByText('A model on this computer, or your own key.'));
    expect(contrast(title.color, behind), 'title').toBeGreaterThanOrEqual(4.5);
    expect(contrast(line.color, behind), 'line').toBeGreaterThanOrEqual(4.5);
    await quiet.getByRole('button', { name: 'Choose one' }).click();
    await expect(pressed(page)).toHaveText('pressed: choose one');
  });
}

test('connect cards keep their words and buttons inside them in a narrow window', async ({
  page,
  extensionId,
}) => {
  // The gallery's padding leaves each card 320px, where the AI step gives a card 420px even in a
  // 500px window (one column, with the step's 40px sides).
  await page.setViewportSize({ width: 400, height: 900 });
  await openGallery(page, extensionId, 'light');
  const cards = page.getByRole('region', { name: 'Connect cards' });

  expect(await spills(cards)).toEqual([]);
  // A button keeps its own width, so its words and any logo are never squeezed.
  const button = card(cards, 'A free Gemini key').getByRole('button');
  const [box, room] = await Promise.all([
    button.boundingBox(),
    card(cards, 'A free Gemini key').boundingBox(),
  ]);
  expect(box?.width ?? 0).toBeLessThan((room?.width ?? 0) - 40);
  // The check never sits on the title.
  const connected = card(cards, 'Free AI with OpenRouter');
  const [heading, check] = await Promise.all([
    connected.getByRole('heading').boundingBox(),
    connected.locator('svg').boundingBox(),
  ]);
  expect((heading?.x ?? 0) + (heading?.width ?? 0)).toBeLessThanOrEqual(check?.x ?? 0);
});
