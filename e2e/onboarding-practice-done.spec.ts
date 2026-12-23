import type { Locator, Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { giveResume, settled } from './onboarding-steps';

/*
 * Practice done (SPEC 4.1, step 8): submitting the practice application shows the real result, how
 * long it took, the fields filled from the profile, the answers of theirs that went in (now
 * saved), and nothing sent anywhere; then on to "you're set".
 */

/** How many of the page's animations, by the names their keyframes are given, match `pattern`. */
const playing = (page: Page, pattern: string) =>
  page.evaluate(
    (source) =>
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation instanceof CSSAnimation && new RegExp(source).test(animation.animationName),
        ).length,
    pattern,
  );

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
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice`);
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  const form = page.getByRole('form');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = panel.getByRole('region', { name: 'One for you' });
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
  // Screen readers hear each number once, with its words; the eye sees it roll up to the same.
  await expect(page.getByRole('listitem')).toHaveText([
    /8 fields filled for you$/,
    /1 answer from you, saved for next time$/,
    /0 sent anywhere: it was practice\.$/,
  ]);
  await expect(
    page.getByRole('listitem').first().locator('[aria-hidden="true"]').first(),
  ).toHaveText('8');
  await expect(
    page.getByText(
      'That’s how fillfree applies for you: it fills the form, you check it, then you submit.',
    ),
  ).toBeVisible();
  // The stamp lands on a picture of the application as it went, its words as the form's were.
  await expect(
    page.getByText('Practice Studio · Practice application', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Alex Rivera', { exact: true })).toBeVisible();
  await expect(page.getByText('alex.rivera@example.com', { exact: true })).toBeVisible();
  expect(await playing(page, '_stamp_')).toBe(1);
  expect(sent).toEqual([]);
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page).toHaveURL(/#\/set$/);
  // The record counts the practice run with the rest.
  const record = page.getByRole('region', { name: 'Your setup' });
  await expect(record.locator('dd').last()).toHaveText('Tried');
});

test('its picture starts level with the title, and each number’s words break where they read', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice`);
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  const form = page.getByRole('form');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = panel.getByRole('region', { name: 'One for you' });
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect(card.getByRole('status')).toContainText('Saved.');
  await form
    .getByLabel('Will you now or in the future need visa sponsorship to work in the UK?')
    .selectOption('No');
  await form.getByRole('button', { name: 'Submit application' }).click();
  await expect(page).toHaveURL(/#\/practice-done$/);
  await settled(page);

  // The two halves share their top line: the picture starts with the title's highlighter.
  const [mark, picture] = await Promise.all([
    page.getByRole('heading', { level: 1 }).locator('[data-sweep]').boundingBox(),
    page.locator('main > div:nth-child(2)').boundingBox(),
  ]);
  if (mark === null || picture === null) throw new Error('Not on screen.');
  expect(Math.abs(picture.y - mark.y)).toBeLessThanOrEqual(1);
  expect(picture.x).toBeGreaterThan(mark.x + mark.width);

  // Each number's words, line by line as drawn: none ends on the word that starts the next
  // thought ("sent anywhere: it / was practice.").
  const lines = await page.getByRole('listitem').evaluateAll((items) =>
    items.map((item) => {
      const text = item.querySelectorAll('[aria-hidden="true"]')[1]?.firstElementChild?.firstChild;
      if (!(text instanceof Text)) return [];
      const drawn: string[] = [];
      let top: number | undefined;
      for (const word of text.data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const y = Math.round(range.getBoundingClientRect().top);
        if (y === top) drawn[drawn.length - 1] = `${drawn.at(-1) ?? ''} ${word[0]}`;
        else drawn.push(word[0]);
        top = y;
      }
      return drawn;
    }),
  );
  expect(lines).toEqual([
    ['fields filled for you'],
    ['answer from you,', 'saved for next time'],
    ['sent anywhere:', 'it was practice.'],
  ]);
});

test('its picture’s heading keeps clear of the stamp, its eyebrow on one line', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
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
    .getByLabel('Will you now or in the future need visa sponsorship to work in the UK?')
    .selectOption('No');
  await form.getByRole('button', { name: 'Submit application' }).click();
  await expect(page).toHaveURL(/#\/practice-done$/);
  await settled(page);

  // The eyebrow's words as drawn, against the stamp's farthest left with the ring of the page round
  // it: the stamp is turned, so its box is the most it reaches. One line is under two of its type,
  // measured unturned.
  const picture = page.locator('main > div:nth-child(2)');
  const { height, size, end, ring } = await picture.evaluate((element) => {
    const eyebrow = [...element.querySelectorAll('span')].find((each) =>
      each.textContent.endsWith('Practice application'),
    );
    const stamp = element.querySelector('svg')?.parentElement ?? undefined;
    if (eyebrow === undefined || stamp === undefined) throw new Error('No eyebrow or stamp.');
    const range = document.createRange();
    range.selectNodeContents(eyebrow);
    const spread = /(\d+(?:\.\d+)?)px\s*$/.exec(getComputedStyle(stamp).boxShadow)?.[1];
    return {
      height: eyebrow.offsetHeight,
      size: Number.parseFloat(getComputedStyle(eyebrow).fontSize),
      end: Math.max(...[...range.getClientRects()].map(({ right }) => right)),
      ring: stamp.getBoundingClientRect().left - Number(spread),
    };
  });
  expect(height).toBeLessThan(2 * size);
  expect(end).toBeLessThanOrEqual(ring - 16);
});

test('a number that rolled up leaves nothing of an earlier digit beside it', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  // At the reference's window, where the hairline stood in every run.
  await page.setViewportSize({ width: 1440, height: 900 });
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
    .getByLabel('Will you now or in the future need visa sponsorship to work in the UK?')
    .selectOption('No');
  await form.getByRole('button', { name: 'Submit application' }).click();
  await expect(page).toHaveURL(/#\/practice-done$/);
  const number = page.getByRole('listitem').first().locator('b');
  await expect(number).toHaveText('8');
  await settled(page);
  // The page at rest, as the person goes on seeing it: the hairline wasn't there as the moment
  // ended, and stood there a second later (Chromium draws the row again once nothing moves).
  await page.waitForTimeout(1500);
  const box = await number.boundingBox();
  if (box === null) throw new Error('The number isn’t on screen.');
  // The strip to the right of the number, its height: the page's ground and nothing else. A
  // hairline stood there, the right edge of a digit it had rolled through.
  const strip = await pixelsIn(
    page,
    await page.screenshot({
      clip: { x: Math.ceil(box.x + box.width), y: box.y, width: 4, height: box.height },
    }),
  );
  const ground = strip.data.slice(0, 4).join();
  const marked = [];
  for (let at = 0; at < strip.data.length; at += 4) {
    if (strip.data.slice(at, at + 4).join() !== ground) marked.push(at / 4);
  }
  expect(marked).toEqual([]);
});

test('everything on it is in by 400 ms, “Finish setup” too', async ({ page, extensionId }) => {
  await withMotion(page);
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
    .getByLabel('Will you now or in the future need visa sponsorship to work in the UK?')
    .selectOption('No');
  await form.getByRole('button', { name: 'Submit application' }).click();
  await expect(page).toHaveURL(/#\/practice-done$/);

  // Its moment, held 400 ms in.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      if (
        !(animation instanceof CSSAnimation) ||
        !/_up_|_stamp_|highlight|inked|ahead/.test(animation.animationName)
      )
        continue;
      animation.pause();
      animation.currentTime = 400;
    }
  });
  /** How much of it shows: its opacity, and every one it sits in. */
  const shown = (locator: Locator) =>
    locator.evaluate((element) => {
      let opacity = 1;
      for (let at: Element | null = element; at !== null; at = at.parentElement) {
        opacity *= Number(getComputedStyle(at).opacity);
      }
      return opacity;
    });
  expect(await shown(page.getByRole('button', { name: 'Finish setup' }))).toBeGreaterThanOrEqual(
    0.75,
  );
  expect(
    await shown(page.getByText(/^That’s how fillfree applies for you/)),
  ).toBeGreaterThanOrEqual(0.75);
  expect(await shown(page.getByRole('listitem').first())).toBeGreaterThanOrEqual(0.75);
  const highlight = await page
    .getByRole('heading', { level: 1 })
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
  await expect(page.getByRole('listitem')).toHaveCount(0);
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
  await expect(page.getByRole('listitem').first()).toHaveText(/8 fields filled for you$/);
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
      'I want work that helps small shops run their week, and room to grow as a designer. I like ' +
        'that this team builds tools people open every morning, and I’d like to learn from people ' +
        'who ship often.',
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
