import type { Page } from '@playwright/test';
import { hostBoard, madeUp } from './board-files';
import { expect, test, withMotion } from './fixtures';
import { playing } from './motion';
import {
  giveResume,
  holdReads,
  putSetting,
  releaseReads,
  settled,
  storedSetting,
} from './onboarding-steps';
import { readStore } from './storage';

/*
 * Onboarding's last screen, "you're set" (SPEC 4.1, screen 9): the brand surface again, their name
 * as written, how many answers are saved, a line that fillfree asks before it works on a new site,
 * only the next steps that exist, the record of what setup gave fillfree, and SPEC 4.1's biggest
 * moment.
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
  // Beside the words, the record of what setup gave fillfree: the resume read, the answers, and
  // "Not now" for the rest, the practice run skipped among them.
  const record = page.getByRole('region', { name: 'Your setup' });
  await expect(record.locator('p').first()).toHaveText('Your setup2 of 6');
  await expect(record.locator('dd')).toHaveText([
    '2 roles · 1 degree · 4 skills',
    'Not now',
    'Not now',
    '2 saved',
    'Not now',
    'Not now',
  ]);
  // Only the next steps that exist.
  await expect(page.getByRole('main').getByRole('button')).toHaveText(['open the dashboard']);

  await page.getByRole('button', { name: 'open the dashboard' }).click();
  await expect(page).toHaveURL(new RegExp(`chrome-extension://${extensionId}/dashboard.html`));
  expect(await storedSetting(page, 'onboardingDone')).toContain('set');
});

test('its words and the record sit level, in the middle of the space under the header', async ({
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
  // The record beside them, whole in the window, its middle level with theirs.
  const record = await page.locator('main + div').boundingBox();
  const words = await page.getByRole('main').boundingBox();
  if (record === null || words === null) throw new Error('Not on screen.');
  expect(record.y + record.height).toBeLessThanOrEqual(900);
  expect(record.x).toBeGreaterThanOrEqual(words.x + words.width);
  expect(Math.abs(record.y + record.height / 2 - (words.y + words.height / 2))).toBeLessThan(1);
});

test('the job board’s jobs come while setup goes on, for the Jobs page to open on', async ({
  context,
  page,
  extensionId,
}) => {
  const asked = await hostBoard(context, {
    US: madeUp(90, 'Peachquay, GA', { countries: ['US'] }),
  });
  const times = () => asked.filter((name) => name === 'index.json').length;
  const step = async (name: string) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/${name}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  };
  await step('resume');
  await giveResume(page, 'alex-rivera.pdf');
  // Not before they're past it, as it says what to score by and where they live.
  expect(asked).toEqual([]);
  await page.getByRole('button', { name: 'continue' }).click();
  await expect
    .poll(() => readStore(page, 'fillfree', 'shelves'))
    .toContain('US-0123456789ab.json.gz');
  // Not again at each step, nor back at the resume or from connecting an AI, but once more at the
  // end, for what they've said since.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/connect/gemini`);
  await expect(page.getByRole('heading', { name: /Gemini/ }).first()).toBeVisible();
  for (const name of ['ai', 'resume', 'profile', 'answers', 'pin']) await step(name);
  await page.waitForTimeout(300);
  expect(times()).toBe(1);
  await step('set');
  await expect.poll(times).toBe(2);
  // Going back from there isn't asking either.
  await step('pin');
  await page.waitForTimeout(300);
  expect(times()).toBe(2);
});

test('the job board waits for a resume that’s still being read as they go on', async ({
  context,
  page,
  extensionId,
}) => {
  const asked = await hostBoard(context, {
    US: madeUp(90, 'Peachquay, GA', { countries: ['US'] }),
  });
  await holdReads(page);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
  await page.waitForTimeout(300);
  expect(asked).toEqual([]);
  await releaseReads(page);
  await expect.poll(() => asked).toContain('index.json');
});

test('the Jobs page’s list is ready before the page first opens', async ({
  context,
  page,
  extensionId,
}) => {
  await hostBoard(context, { US: madeUp(90, 'Peachquay, GA', { countries: ['US'] }) });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await atSet(page, extensionId);
  await expect.poll(() => readStore(page, 'fillfree', 'board')).toContain('list as left');
  // The page's own reading of the jobs never answers, so what shows is what was ready.
  await page.addInitScript(() => {
    class Silent extends EventTarget {
      postMessage() {
        return undefined;
      }
      terminate() {
        return undefined;
      }
    }
    Object.assign(globalThis, { Worker: Silent });
  });
  await page.getByRole('button', { name: 'open the dashboard' }).click();
  await expect(page.getByRole('list', { name: 'Jobs' }).getByRole('listitem')).toHaveCount(25);
  await expect(page.getByText('90 jobs', { exact: true })).toBeVisible();
});

test('adding a resume from Profiles doesn’t ask for the job board’s jobs', async ({
  context,
  page,
  extensionId,
}) => {
  const asked = await hostBoard(context, {
    US: madeUp(90, 'Peachquay, GA', { countries: ['US'] }),
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html?from=profiles#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html?from=profiles#/profile`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.waitForTimeout(300);
  expect(asked).toEqual([]);
});

test('in a narrow window the record stands whole under the words, on their left edge', async ({
  page,
  extensionId,
}) => {
  await atSet(page, extensionId);
  const heading = page.getByRole('heading', { level: 1 });
  const record = page.locator('[class*="record"]');
  for (const [width, edge] of [
    [700, 0],
    // On a phone it runs nearer the window's edges than the words, the same on both sides.
    [414, -40],
  ] as const) {
    await page.setViewportSize({ width, height: 896 });
    await expect(async () => {
      const words = await heading.boundingBox();
      const card = await record.boundingBox();
      if (words === null || card === null) throw new Error('Neither is on screen');
      expect(card.x - words.x).toBeCloseTo(edge, 0);
      expect(card.y).toBeGreaterThan(words.y + words.height);
      expect(card.width).toBeGreaterThanOrEqual(Math.min(width - 2 * card.x, 520));
    }).toPass();
  }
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

test('the biggest moment plays as it appears', async ({ page, extensionId }) => {
  await withMotion(page);
  await withResumeAndAnswers(page, extensionId);
  await atSet(page, extensionId);
  // SPEC 4.1: "set" gets the highlighter, and each row of the record that's done sweeps in on it,
  // its disc popping: here the resume's and the answers'.
  expect(await playing(page, 'highlight-sweep')).toBe(3);
  expect(await playing(page, '_pop_')).toBe(2);
  expect(await playing(page, '_rise_|_sweep_')).toBe(0);
});

/** The brand fields' middle one as drawn on the welcome: how far its fill runs in the field's own
    units (420 wide), and how much of its caret shows. */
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

test('the welcome’s field is begun, its caret there to go on', async ({ page, extensionId }) => {
  await withMotion(page);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/welcome`);
  // Drawn first: the page waits on its database, and until it draws nothing moves to wait for.
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await settled(page);
  expect(await middleField(page)).toEqual({ filled: 250, caret: 1 });
});

test('its headline leads, and the record rises after it, not before any words show', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atSet(page, extensionId);
  // Held 250 ms in: the headline is most of the way in, and the record hasn't begun to rise.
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
  // The record hasn't begun to come in: it waits for the words and the button.
  const record = await page
    .locator('main + div')
    .evaluate((element) => Number(getComputedStyle(element).opacity));
  expect(record).toBe(0);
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
      if (
        !(animation instanceof CSSAnimation) ||
        !/_up_|highlight|inked|ahead/.test(animation.animationName)
      )
        continue;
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
