import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { contrast, openGallery, pressed, spills } from './gallery';

/** An element's colours, as computed. */
const style = (locator: Locator) =>
  locator.evaluate((element) => {
    const computed = getComputedStyle(element);
    return { color: computed.color, fill: computed.backgroundColor, stroke: computed.stroke };
  });

for (const theme of ['light', 'dark'] as const) {
  test(`the empty state: one line with one highlighted word, one sentence, one pill, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const empty = page.getByRole('region', { name: 'nothing saved yet.' });

    await expect(empty.locator('[data-size="title"]')).toHaveCount(1);
    const sentence = empty.getByText('save a job from the feed or from any job page');
    await expect(sentence).toBeVisible();
    const pill = empty.getByRole('button', { name: 'browse jobs' });
    expect((await pill.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await pill.click();
    await expect(pressed(page)).toHaveText('pressed: browse jobs');

    const ground = (await style(empty)).fill;
    const title = await style(empty.getByRole('heading'));
    const word = await style(empty.locator('[data-size="title"]'));
    const text = await style(sentence);
    const cta = await style(pill);
    expect(contrast(title.color, ground), 'title').toBeGreaterThanOrEqual(4.5);
    expect(contrast(word.color, word.fill), 'highlighted word').toBeGreaterThanOrEqual(4.5);
    expect(contrast(text.color, ground), 'sentence').toBeGreaterThanOrEqual(4.5);
    expect(contrast(cta.color, cta.fill), 'pill').toBeGreaterThanOrEqual(4.5);
  });

  test(`the error state says what happened and what to do, and is announced, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await openGallery(page, extensionId, theme);
    const error = page.getByRole('alert');

    await expect(error).toContainText('Couldn’t load the feed.');
    await expect(error).toContainText('Check your connection, then try again.');
    await expect(error.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    await error.getByRole('button', { name: 'Try again' }).click();
    await expect(pressed(page)).toHaveText('pressed: try again');

    const panel = (await style(page.getByRole('region', { name: 'States' }))).fill;
    const title = await style(error.getByText('Couldn’t load the feed.'));
    const text = await style(error.getByText('Check your connection', { exact: false }));
    const icon = await style(error.locator('svg'));
    expect(contrast(title.color, panel), 'title').toBeGreaterThanOrEqual(4.5);
    expect(contrast(text.color, panel), 'sentence').toBeGreaterThanOrEqual(4.5);
    expect(contrast(icon.stroke, panel), 'icon').toBeGreaterThanOrEqual(3);
  });

  test(`the states keep their text inside them at the panel's narrowest, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await openGallery(page, extensionId, theme);
    expect(await spills(page.getByRole('region', { name: 'States' }))).toEqual([]);
  });
}
