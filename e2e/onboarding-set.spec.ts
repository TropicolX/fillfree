import type { Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { giveResume, putSetting, settled, storedSetting } from './onboarding-steps';

/*
 * Onboarding's last screen, "you're set" (SPEC 4.1, screen 9): the brand surface again, their name
 * as written, how many answers are saved, a line that fillfree asks before it works on a new site,
 * only the next steps that exist, and SPEC 4.1's biggest moment.
 */

/** Alex Rivera's resume read, then two answers saved on "answer once". */
async function withResumeAndAnswers(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/answers`);
  await putSetting(page, 'workIn', []);
  await putSetting(page, 'answersAskLater', ['elsewhere']);
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Would you move for a job?' }),
  ).toBeVisible();
  await page.keyboard.press('1');
  await expect(
    page.getByRole('heading', { level: 2, name: 'When could you start?' }),
  ).toBeFocused();
  await page.keyboard.press('1');
  await expect(
    page.getByRole('heading', { level: 2, name: 'What salary are you after?' }),
  ).toBeFocused();
}

async function atSet(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/set`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

/** The saved-answers line as screen readers hear it, whole. */
const spoken = (page: Page) => page.locator('[class*="spoken"]');

test('says they are set by the name they wrote, counts the answers saved, and goes on', async ({
  page,
  extensionId,
}) => {
  await withResumeAndAnswers(page, extensionId);
  await atSet(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re set, Alex.');
  await expect(spoken(page)).toHaveText('2 answers saved. you won’t type these again.');
  // The number rolls up for the eye, to the real count.
  await expect(page.locator('[aria-hidden="true"]', { hasText: 'answers saved' })).toHaveText(
    '2 answers saved. you won’t type these again.',
  );
  // The number in the surface's white, its words quieter, as the reference sets them, in dark too.
  const shown = page.locator('[aria-hidden="true"]', { hasText: 'answers saved' });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const colours = await shown.evaluate((line) => ({
      number: getComputedStyle(line.querySelector('b') ?? line).color,
      words: getComputedStyle(line).color,
    }));
    expect(colours.number).toBe('rgb(255, 255, 255)');
    expect(colours.words).not.toBe(colours.number);
  }
  await expect(
    page.getByText('on a new site, fillfree asks before it does anything.'),
  ).toBeVisible();
  // Only the next steps that exist.
  await expect(page.getByRole('main').getByRole('button')).toHaveText(['open the dashboard']);

  await page.getByRole('button', { name: 'open the dashboard' }).click();
  await expect(page).toHaveURL(new RegExp(`chrome-extension://${extensionId}/dashboard.html`));
  expect(await storedSetting(page, 'onboardingDone')).toContain('set');
});

test('its words and the drawing sit level, in the middle of the space under the header', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withResumeAndAnswers(page, extensionId);
  await atSet(page, extensionId);
  await settled(page);
  const header = await page.getByRole('banner').boundingBox();
  const first = await page.getByRole('heading', { level: 1 }).boundingBox();
  const last = await page
    .getByText('on a new site, fillfree asks before it does anything.')
    .boundingBox();
  if (header === null || first === null || last === null) throw new Error('Not on screen.');
  // As much room above them as below, give or take the page's padding at the foot.
  const above = first.y - (header.y + header.height);
  const below = 900 - (last.y + last.height);
  expect(Math.abs(above - below)).toBeLessThanOrEqual(80);
  // The drawing beside them, whole in the window, its middle level with theirs.
  const fields = await page.locator('svg[viewBox="0 0 560 416"]').boundingBox();
  const words = await page.getByRole('main').boundingBox();
  if (fields === null || words === null) throw new Error('Not on screen.');
  expect(fields.y + fields.height).toBeLessThanOrEqual(900);
  expect(fields.x).toBeGreaterThanOrEqual(words.x + words.width);
  expect(Math.abs(fields.y + fields.height / 2 - (words.y + words.height / 2))).toBeLessThan(1);
});

test('with no name and no answers saved, it says only that they are set', async ({
  page,
  extensionId,
}) => {
  await atSet(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re set.');
  await expect(spoken(page)).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`chrome-extension://${extensionId}/dashboard.html`));
});

/** How many of the page's animations, by the names their keyframes are given, match `pattern`. */
const playing = (page: Page, pattern: string) =>
  page.evaluate(
    (source) =>
      document
        .getAnimations()
        .filter((animation) => new RegExp(source).test((animation as CSSAnimation).animationName))
        .length,
    pattern,
  );

test('the biggest moment plays as it appears', async ({ page, extensionId }) => {
  await withMotion(page);
  await atSet(page, extensionId);
  // SPEC 4.1: the welcome's three fields rise from the bottom edge, the middle one fills like the
  // logo with its caret moving across, the check pops, and "set" gets the highlighter.
  expect(await playing(page, '_rise_')).toBe(3);
  expect(await playing(page, '_sweep_')).toBe(1);
  expect(await playing(page, '_caret_')).toBe(1);
  expect(await playing(page, '_pop_')).toBe(1);
  expect(await playing(page, 'highlight-sweep')).toBe(1);
});

/** The brand fields' middle one as drawn: how far its fill runs in the field's own units (420
    wide), and how much of its caret shows. */
const middleField = (page: Page) =>
  page.locator('svg[class*="_fields_"]').evaluate((svg) => {
    const [, field, fill, caret] = [...svg.querySelectorAll('rect')];
    if (field === undefined || fill === undefined || caret === undefined) throw new Error('fields');
    const shown = (element: Element | null): number =>
      element === null || element === svg
        ? 1
        : Number(getComputedStyle(element).opacity) * shown(element.parentElement);
    return {
      filled: Math.round(
        (fill.getBoundingClientRect().width / field.getBoundingClientRect().width) * 420,
      ),
      caret: shown(caret),
    };
  });

test('the welcome’s field ends filled: here it fills to its end, and its caret goes', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/welcome`);
  await settled(page);
  // On the welcome the field is begun, its caret there to go on.
  expect(await middleField(page)).toEqual({ filled: 250, caret: 1 });
  await atSet(page, extensionId);
  await settled(page);
  expect(await middleField(page)).toEqual({ filled: 364, caret: 0 });
  // With reduced motion it's full at once, with no caret.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(await middleField(page)).toEqual({ filled: 364, caret: 0 });
});

test('its headline leads, and the fields rise after it, not before any words show', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atSet(page, extensionId);
  // Held 250 ms in: the headline is most of the way in, and no field has begun to rise.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = 250;
    }
  });
  const headline = await page
    .getByRole('heading', { level: 1 })
    .evaluate((element) => Number(getComputedStyle(element).opacity));
  expect(headline).toBeGreaterThanOrEqual(0.6);
  const risen = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => (animation as CSSAnimation).animationName.includes('_rise_'))
      .map((animation) => {
        const { delay = 0 } = animation.effect?.getTiming() ?? {};
        return Number(animation.currentTime) > delay;
      }),
  );
  expect(risen).toEqual([false, false, false]);
  // And none of them shows yet: each waits under the drawing's foot, which hides what's under it.
  const shown = await page.locator('svg[viewBox="0 0 560 416"]').evaluate((drawing) => {
    const foot = drawing.getBoundingClientRect().bottom;
    return [...drawing.querySelectorAll('rect')].filter(
      (part) => part.getBoundingClientRect().top < foot - 1,
    ).length;
  });
  expect(shown).toBe(0);
});

test('its count rolls as its line comes in, and the highlight and the button are in by 400 ms', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await withResumeAndAnswers(page, extensionId);
  // The count is timed in code, so the page's clock holds it from the moment the screen appears.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await atSet(page, extensionId);
  // The line as seen, its noun said for the number shown ("1 answer saved", then "answers").
  const line = page.locator('[aria-hidden="true"]', { hasText: /answers? saved/ });
  const count = line.locator('b');
  await expect(count).toHaveText('0');
  // A frame at a time to 300 ms: each says its noun for its number, never "1 answers", and by
  // then the number is on its way: "0 answers saved" never stands.
  const seen: string[] = [];
  for (let ms = 0; ms < 300; ms += 16) {
    await page.clock.runFor(16);
    seen.push((await line.textContent()) ?? '');
  }
  expect(seen.some((words) => words.startsWith('1 answer saved'))).toBe(true);
  expect(seen.filter((words) => words.startsWith('1 answers'))).toEqual([]);
  await expect(count).not.toHaveText('0');

  // The highlight and the way on are in by 400 ms.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      if (!/_up_|highlight|inked|ahead/.test((animation as CSSAnimation).animationName)) continue;
      animation.pause();
      animation.currentTime = 400;
    }
  });
  const button = page.getByRole('button', { name: 'open the dashboard' });
  const shown = await button.evaluate((element) => {
    let opacity = 1;
    for (let at: Element | null = element; at !== null; at = at.parentElement) {
      opacity *= Number(getComputedStyle(at).opacity);
    }
    return opacity;
  });
  expect(shown).toBeGreaterThanOrEqual(0.75);
  const highlight = await page
    .getByRole('heading', { level: 1 })
    .locator('[data-sweep]')
    .evaluate((word) => new DOMMatrix(getComputedStyle(word, '::before').transform).a);
  expect(highlight).toBeGreaterThanOrEqual(0.5);
});

test('with reduced motion it is all there at once, the real count too', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await withResumeAndAnswers(page, extensionId);
  await atSet(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re set, Alex.');
  await expect(page.locator('[aria-hidden="true"]', { hasText: 'answers saved' })).toHaveText(
    '2 answers saved. you won’t type these again.',
  );
  expect(await playing(page, '_rise_|_sweep_|_caret_|_pop_|highlight')).toBe(0);
});
