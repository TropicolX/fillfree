import type { Locator, Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { playing } from './motion';
import { giveResume, settled } from './onboarding-steps';

/*
 * Practice done (SPEC 4.1, step 8): submitting the practice application shows the real result, how
 * long it took, the fields filled from the profile, the answers of theirs that went in (now
 * saved), and nothing sent anywhere; then on to "you're set".
 */

/** The application as it went, a picture of it on the desk. */
const sheet = (page: Page) => page.locator('[class*="_sheet_"]');
const stamp = (page: Page) => page.locator('[class*="_stamp_"]');

/** Alex Rivera's resume read, and the practice run filled to its card. */
async function filledToItsCard(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice`);
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  return panel.getByRole('region', { name: 'One for you' });
}

/** The question the card asks left to them, sponsorship answered, and the application sent. */
async function practised(page: Page, extensionId: string) {
  const card = await filledToItsCard(page, extensionId);
  await card.getByRole('button', { name: 'I’ll type it myself' }).click();
  const form = page.getByRole('form');
  await form
    .getByLabel('Will you now or in the future need visa sponsorship to work in the UK?')
    .selectOption('No');
  await form.getByRole('button', { name: 'Submit application' }).click();
  await expect(page).toHaveURL(/#\/practice-done$/);
}

/** A picture of `element` as it's drawn now: its width, and its pixels as RGBA. */
async function pixelsOf(page: Page, element: Locator): Promise<{ width: number; data: number[] }> {
  return pixelsIn(page, await element.screenshot());
}

/** A PNG's width, and its pixels as RGBA. */
function pixelsIn(page: Page, png: Buffer): Promise<{ width: number; data: number[] }> {
  return page.evaluate(
    async (bytes) => {
      const bitmap = await createImageBitmap(
        new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('No canvas to read the picture with.');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      return { width: bitmap.width, data: [...data] };
    },
    [...png],
  );
}

test('shows how long it took, what was filled, the answer saved, and nothing sent', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  const card = await filledToItsCard(page, extensionId);
  const form = page.getByRole('form');
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect(card.getByRole('status')).toContainText('Saved.');
  await form
    .getByLabel('Will you now or in the future need visa sponsorship to work in the UK?')
    .selectOption('No');
  // Nothing leaves the page as it's submitted: no request goes to any site.
  const sent: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) sent.push(request.url());
  });
  await form.getByRole('button', { name: 'Submit application' }).click();

  await expect(page).toHaveURL(/#\/practice-done$/);
  // The practice run's segment, the bar's last, shows it finished, filling from the left.
  const last = page.locator('header [data-state]').last();
  await expect(last).toHaveAttribute('data-state', 'done');
  await expect(last).toHaveAttribute('data-filling', '');
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toBeFocused();
  await expect(title).toHaveText(/^done in \d+ seconds?\.$/);
  await expect(
    page.getByText(
      '8 fields filled for you, and 1 answer from you, kept for next time. Nothing was sent: it was practice.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      'On a real form it’s the same: fillfree fills it, you check it, then you send it.',
    ),
  ).toBeVisible();
  // The stamp lands on a picture of the application as it went, its words as the form's were.
  await expect(sheet(page).getByText('Practice Studio', { exact: true })).toBeVisible();
  await expect(sheet(page).getByText('Alex Rivera', { exact: true })).toBeVisible();
  await expect(sheet(page).getByText('alex.rivera@example.com', { exact: true })).toBeVisible();
  expect(await playing(page, '_stamp_')).toBe(1);
  expect(sent).toEqual([]);
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page).toHaveURL(/#\/set$/);
  // The practice form is among what setup made.
  await expect(page.getByText('A practice form', { exact: true })).toBeVisible();
});

test('its picture and the stamp on it are whole in the window, beside the words and the way on', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await practised(page, extensionId);
  await settled(page);
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height });
    await settled(page);
    const words = await page.getByRole('heading', { level: 1 }).boundingBox();
    const on = await page.getByRole('button', { name: 'Finish setup' }).boundingBox();
    if (words === null || on === null) throw new Error('Not on screen.');
    expect(on.y + on.height).toBeLessThanOrEqual(height);
    for (const part of [sheet(page), stamp(page)]) {
      const box = await part.boundingBox();
      if (box === null) throw new Error('Not on screen.');
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(box.x).toBeGreaterThan(words.x + words.width / 2);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
  }
});

test('its picture’s heading keeps clear of the stamp, its eyebrow on one line', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await practised(page, extensionId);
  await settled(page);

  // The heading's words as drawn, against the stamp's farthest left: the stamp is turned, so its box
  // is the most it reaches.
  const { lines, end } = await sheet(page).evaluate((element) => {
    const range = document.createRange();
    const rects = [...element.querySelectorAll('span')].slice(0, 2).map((words) => {
      range.selectNodeContents(words);
      return [...range.getClientRects()];
    });
    const eyebrow = rects[0] ?? [];
    return {
      lines: new Set(eyebrow.map(({ top }) => Math.round(top))).size,
      end: Math.max(...rects.flat().map(({ right }) => right)),
    };
  });
  const mark = await stamp(page).boundingBox();
  expect(lines).toBe(1);
  expect(end).toBeLessThanOrEqual((mark?.x ?? Number.NaN) - 8);
});

test('its words lead, and the way on is in by 400 ms, the highlight soon after', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await practised(page, extensionId);
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText(/^done in/);
  /** Every animation the screen came with, held `ms` after it set off. */
  const held = (ms: number) =>
    page.evaluate((time) => {
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = time;
      }
    }, ms);
  /** How much of it shows: its opacity, and every one it sits in. */
  const shown = (locator: Locator) =>
    locator.evaluate((element) => {
      let opacity = 1;
      for (let at: Element | null = element; at !== null; at = at.parentElement) {
        opacity *= Number(getComputedStyle(at).opacity);
      }
      return opacity;
    });
  await held(400);
  expect(await shown(title)).toBeGreaterThanOrEqual(0.75);
  expect(await shown(page.getByText(/^8 fields filled for you/))).toBeGreaterThanOrEqual(0.75);
  expect(await shown(page.getByRole('button', { name: 'Finish setup' }))).toBeGreaterThanOrEqual(
    0.75,
  );
  await held(600);
  const highlight = await title
    .locator('[data-sweep]')
    .evaluate((word) => new DOMMatrix(getComputedStyle(word, '::before').transform).a);
  expect(highlight).toBeGreaterThanOrEqual(0.5);
});

test('opened again later, it says the practice is done, with no numbers it doesn’t have', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice-done`);
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toBeFocused();
  await expect(title).toHaveText('practice done.');
  await expect(page.getByText(/filled for you/)).toHaveCount(0);
  await expect(sheet(page)).toHaveCount(0);
  // Enter goes on, as on every step.
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/set$/);
});

test('a field cleared and filled again counts once, in the panel and after', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.clock.install();
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice`);
  // Time stands still, so the run waits after its first field until the test moves it on.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  const form = page.getByRole('form');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(form.getByLabel('First name', { exact: true })).toHaveValue('Alex');
  await panel.getByRole('button', { name: 'Stop' }).click();
  await page.clock.runFor(200);
  await page.clock.resume();
  // Cleared, then filled again by "Fill the rest": still one field.
  await form.getByLabel('First name', { exact: true }).fill('');
  await panel.getByRole('button', { name: 'Fill the rest' }).click();
  await expect(panel.getByRole('status').first()).toHaveText(
    'Filled 8 of 10 fields. 2 left for you.',
  );
  await expect(form.getByLabel('First name', { exact: true })).toHaveValue('Alex');
  await form.getByRole('button', { name: 'Submit application' }).click();
  await expect(
    page.getByText('8 fields filled for you. Nothing was sent: it was practice.', { exact: true }),
  ).toBeVisible();
});

test('its picture shows a long answer’s first two lines, and nothing of a third', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice`);
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  const form = page.getByRole('form');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await panel
    .getByRole('region', { name: 'One for you' })
    .getByRole('button', { name: 'I’ll type it myself' })
    .click();
  await form
    .getByLabel('What are you looking for in your next role?')
    .fill(
      'I want work that helps small shops run their week, with room to grow as a designer, on a ' +
        'team that builds tools people open every morning and ships them often enough for me to ' +
        'see what worked, and to learn from the people who have done it for longer than I have.',
    );
  await form
    .getByLabel('Will you now or in the future need visa sponsorship to work in the UK?')
    .selectOption('No');
  await form.getByRole('button', { name: 'Submit application' }).click();
  await expect(page).toHaveURL(/#\/practice-done$/);
  await settled(page);

  // The answer's box, measured square on: the picture's tilt is only how it's laid down.
  const box = page
    .getByText('What you’re looking for', { exact: true })
    .locator('xpath=following-sibling::*[1]');
  const { lines, below, width } = await box.evaluate((element) => {
    for (let at: Element | null = element; at !== null; at = at.parentElement) {
      if (at instanceof HTMLElement && getComputedStyle(at).rotate !== 'none') {
        at.style.rotate = 'none';
      }
    }
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode();
    if (text === null) throw new Error('The box has no answer in it.');
    const range = document.createRange();
    range.selectNodeContents(text);
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
    const tops = [...new Set(rects.map((rect) => Math.round(rect.top)))].sort((a, b) => a - b);
    const second = rects.filter((rect) => Math.round(rect.top) === tops[1]);
    const outer = element.getBoundingClientRect();
    return {
      lines: tops.length,
      below: Math.max(...second.map((rect) => rect.bottom)) - outer.top,
      width: outer.width,
    };
  });
  // The answer runs past two lines in its box.
  expect(lines).toBeGreaterThan(2);
  const drawn = await pixelsOf(page, box);
  await box.evaluate((element) => {
    element.setAttribute('data-unwritten', '');
  });
  await page.addStyleTag({
    content: `[data-unwritten], [data-unwritten] * {
      color: transparent !important;
      -webkit-text-fill-color: transparent !important;
    }`,
  });
  const blank = await pixelsOf(page, box);
  expect(blank.data).toHaveLength(drawn.data.length);
  // Drawn with its answer and without, the box differs above the second line's foot and is the
  // same below it, its padding and border included: nothing of a third line shows.
  const cut = Math.ceil((below + 2) * (drawn.width / width)) * drawn.width * 4;
  const unlike = (from: number, to: number) =>
    drawn.data
      .slice(from, to)
      .filter((channel, index) => Math.abs(channel - (blank.data[from + index] ?? 0)) > 8).length;
  expect(unlike(0, cut)).toBeGreaterThan(0);
  expect(unlike(cut, drawn.data.length)).toBe(0);
});
