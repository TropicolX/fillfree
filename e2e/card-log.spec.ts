import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery, pressed, spills } from './gallery';

/** An element's text colour and weight, as computed, and the first fill its words are on. */
const style = (locator: Locator) =>
  locator.evaluate((element) => {
    const computed = getComputedStyle(element);
    let under: Element | null = element;
    let fill = computed.backgroundColor;
    while (fill === 'rgba(0, 0, 0, 0)' && under.parentElement !== null) {
      under = under.parentElement;
      fill = getComputedStyle(under).backgroundColor;
    }
    return {
      color: computed.color,
      fill,
      weight: computed.fontWeight,
    };
  });

for (const theme of ['light', 'dark'] as const) {
  test(`the "one for you" card asks in the form's words and takes one press, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const card = page
      .getByRole('region', { name: 'One for you' })
      .filter({ hasText: 'United Kingdom' });
    const question = card.getByText('Are you legally authorized to work in the United Kingdom?');
    await expect(question).toBeVisible();

    // Two short answers share a row at equal widths, as in the reference.
    const [yes, no] = await Promise.all(
      ['Yes', 'No'].map((name) => card.getByRole('button', { name, exact: true }).boundingBox()),
    );
    expect(yes?.height).toBeGreaterThanOrEqual(44);
    expect(no?.y).toBe(yes?.y);
    expect(Math.abs((no?.width ?? 0) - (yes?.width ?? 0))).toBeLessThan(1);
    await card.getByRole('button', { name: 'No', exact: true }).click();
    await expect(pressed(page)).toHaveText('pressed: answer No');

    const fill = (await style(card)).fill;
    const title = await style(
      card.getByRole('heading', { name: 'One for you' }).getByText('One for you'),
    );
    const asked = await style(question);
    const caption = await style(card.getByText(/^fillfree never guesses this\./));
    const answer = await style(card.getByRole('button', { name: 'Yes', exact: true }));
    // The card is the panel's own ground: only its tag is marked.
    expect(fill).toBe((await style(page.getByRole('region', { name: 'Card and log' }))).fill);
    expect(title.fill).toBe('rgb(255, 228, 92)');
    expect(contrast(title.color, title.fill), 'title').toBeGreaterThanOrEqual(4.5);
    expect(contrast(asked.color, fill), 'question').toBeGreaterThanOrEqual(4.5);
    expect(contrast(caption.color, fill), 'caption').toBeGreaterThanOrEqual(4.5);
    expect(contrast(answer.color, answer.fill), 'answer').toBeGreaterThanOrEqual(4.5);
  });

  test(`a notice reads clearly, its title the tag of a card that asks, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const notice = page.getByRole('region', { name: 'Before you use a free key' });
    await expect(notice).toBeVisible();

    const fill = (await style(notice)).fill;
    const title = await style(
      notice
        .getByRole('heading', { name: 'Before you use a free key' })
        .getByText('Before you use a free key'),
    );
    const text = await style(notice.getByText(/^Google may use/));
    expect(title.fill).toBe('rgb(255, 228, 92)');
    expect(contrast(title.color, title.fill), 'title').toBeGreaterThanOrEqual(4.5);
    expect(contrast(text.color, fill), 'text').toBeGreaterThanOrEqual(4.5);
  });

  test(`the card and the log keep long text inside them at the panel's narrowest, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await openGallery(page, extensionId, theme);
    const card = page
      .getByRole('region', { name: 'One for you' })
      .filter({ hasText: 'employment visa' });

    await expect(card.getByRole('button')).toHaveCount(3);
    expect(await spills(page.getByRole('region', { name: 'Card and log' }))).toEqual([]);
    for (const answer of await card.getByRole('button').all()) {
      expect((await answer.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }

    // An entry that wraps keeps its icon and its time on its first line.
    const entry = page
      .getByRole('list', { name: 'What fillfree did' })
      .getByRole('listitem')
      .first();
    const [icon, text, time] = await Promise.all([
      entry.locator('svg').boundingBox(),
      entry.locator(':scope > span').first().boundingBox(),
      entry.locator(':scope > span').last().boundingBox(),
    ]);
    expect(text?.height).toBeGreaterThan(30);
    expect(Math.abs((time?.y ?? 0) - (text?.y ?? 0))).toBeLessThan(1);
    expect((icon?.y ?? 0) + (icon?.height ?? 0) / 2).toBeLessThan((text?.y ?? 0) + 16);
  });

  test(`the activity log says what fillfree did in plain words, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const log = page.getByRole('list', { name: 'What fillfree did' });
    const entries = log.getByRole('listitem');
    await expect(entries).toHaveText([
      'Filled your email “alexandra.konstantinopoulou@example.com” 14:02',
      'Attached resume.pdf 14:03',
      'Writing “why Parcel?” Now',
    ]);
    // The icons repeat what the words say, so screen readers skip them.
    for (const icon of await log.locator('svg').all()) {
      await expect(icon).toHaveAttribute('aria-hidden', 'true');
    }

    const panel = (await style(page.getByRole('region', { name: 'Card and log' }))).fill;
    const done = await style(entries.nth(0));
    const detail = await style(entries.nth(0).getByText('alexandra.konstantinopoulou@example.com'));
    const time = await style(entries.nth(0).getByText('14:02', { exact: true }));
    const now = await style(entries.nth(2));
    expect(contrast(done.color, panel), 'entry').toBeGreaterThanOrEqual(4.5);
    expect(contrast(detail.color, panel), 'detail').toBeGreaterThanOrEqual(4.5);
    expect(contrast(time.color, panel), 'time').toBeGreaterThanOrEqual(4.5);
    expect(contrast(now.color, panel), 'step in progress').toBeGreaterThanOrEqual(4.5);
    // The step in progress stands out from what's done: accent colour, heavier weight.
    expect(now.color).not.toBe(done.color);
    expect([now.weight, done.weight]).toEqual(['600', '400']);
  });
}
