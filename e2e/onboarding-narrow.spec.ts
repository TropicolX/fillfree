import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';

/*
 * Onboarding in a 320px window, which is what a 1280px window is at 400% zoom (DESIGN 5): nothing
 * runs past the window or out of its card, and the column keeps the bar's 20px sides, level with
 * the logo.
 */

test.use({ viewport: { width: 320, height: 800 } });

/** How far the page runs past the window's right edge: 0 when it fits. */
const pastWindow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

/** The buttons and links in `card` whose right edge is past the card's. */
const outOf = (card: Locator) =>
  card.evaluate((box) => {
    const edge = box.getBoundingClientRect().right;
    return [...box.querySelectorAll('button, a')]
      .filter((each) => each.getBoundingClientRect().right > edge + 0.5)
      .map((each) => each.textContent.trim());
  });

async function open(page: Page, extensionId: string, step: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/${step}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('each step fits a 320px window, its title level with the logo', async ({
  page,
  extensionId,
}) => {
  for (const step of ['resume', 'ai', 'answers', 'pin', 'practice']) {
    await open(page, extensionId, step);
    expect(await pastWindow(page), step).toBeLessThanOrEqual(0);
    // The logo, its tile then its name, starts where its tile does.
    const logo = await page
      .getByRole('banner')
      .getByText('fillfree', { exact: true })
      .boundingBox();
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    if (logo === null || title === null) throw new Error(`No logo or title on ${step}`);
    expect(title.x, step).toBeCloseTo(logo.x, 0);
  }
});

test('in a 320px window, the AI step’s buttons stay inside their cards', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId, 'ai');
  for (const title of ['Your ChatGPT plan', 'Free AI with OpenRouter']) {
    const card = page.getByRole('group', { name: title });
    await expect(card).toBeVisible();
    expect(await outOf(card), title).toEqual([]);
  }
});

test('in a 320px window, the resume step’s words and what a read found stay inside the drop zone', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId, 'resume');
  expect(await pastWindow(page)).toBeLessThanOrEqual(0);
  await giveResume(page);
  expect(await pastWindow(page)).toBeLessThanOrEqual(0);
  // The drop zone is the box around what a read found: each box ends inside its padding.
  const found = page.getByRole('region', { name: 'Your resume file' }).locator('dl');
  const past = await found.evaluate((list) => {
    const zone = list.parentElement;
    if (zone === null) throw new Error('The found boxes have no zone around them');
    const edge =
      zone.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(zone).paddingRight);
    return [...list.querySelectorAll('dd')].map((box) =>
      Math.max(0, Math.round(box.getBoundingClientRect().right - edge)),
    );
  });
  expect(past).toEqual([0, 0, 0]);
});
