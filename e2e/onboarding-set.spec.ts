import type { Locator, Page } from '@playwright/test';
import { hostBoard, madeUp } from './board-files';
import { expect, test, withMotion } from './fixtures';
import { playing } from './motion';
import {
  dropFile,
  dropResume,
  giveResume,
  holdReads,
  ownPaper,
  putSetting,
  releaseReads,
  settled,
  storedSetting,
} from './onboarding-steps';
import { readStore } from './storage';

/*
 * Onboarding's last screen, "you're set" (SPEC 4.1, screen 9): their name as written, how many
 * answers are saved, a line that fillfree asks before it works on a new site, their own paper in
 * front of what setup made, each step passed over with its one button, and SPEC 4.1's biggest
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

/** The sheets behind their paper: what setup made, each by its name and what it came to. */
const made = (page: Page) => page.locator('[class*="_made_"]');
/** The steps passed over, each a small sheet. */
const passed = (page: Page) =>
  page.getByRole('region', { name: 'Left for later' }).getByRole('listitem');
const stamp = (page: Page) => page.locator('[class*="_stamp_"]');

/** How much of it shows: its opacity, and every one it sits in. */
const shown = (locator: Locator) =>
  locator.evaluate((element) => {
    let opacity = 1;
    for (let at: Element | null = element; at !== null; at = at.parentElement) {
      opacity *= Number(getComputedStyle(at).opacity);
    }
    return opacity;
  });

test('says they are set by the name they wrote, counts the answers saved, and goes on', async ({
  page,
  extensionId,
}) => {
  await withResumeAndAnswers(page, extensionId);
  await atSet(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re set, Alex.');
  await expect(
    page.getByText('2 answers saved. You won’t type these again.', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('On a new site, fillfree asks before it does anything.'),
  ).toBeVisible();
  // Their own paper, stamped, in front of what setup made: here the answers, and nothing for what
  // it didn't make.
  await expect(ownPaper(page)).toContainText('Alex Rivera');
  await expect(stamp(page)).toBeVisible();
  await expect(made(page)).toHaveText(['Saved answers2']);
  // Each step they passed over, with its one button, which says the step's name to screen readers.
  await expect(passed(page).getByRole('heading')).toHaveText([
    'Your AI',
    'Your details',
    'Your answers',
    'Your toolbar',
    'A practice form',
  ]);
  await expect(passed(page).getByRole('link')).toHaveText([
    'Pick one',
    'Check them',
    'Answer them',
    'Pin it',
    'Watch it',
  ]);
  await expect(page.getByRole('link', { name: 'Pin it: Your toolbar' })).toHaveAttribute(
    'href',
    /#\/pin$/,
  );
  await expect(page.getByRole('main').getByRole('button')).toHaveText(['Open the dashboard']);

  await page.getByRole('button', { name: 'Open the dashboard' }).click();
  await expect(page).toHaveURL(new RegExp(`chrome-extension://${extensionId}/dashboard.html`));
  expect(await storedSetting(page, 'onboardingDone')).toContain('set');
});

test('what setup made stands behind their paper, and with every step done nothing is left', async ({
  page,
  extensionId,
}) => {
  await withResumeAndAnswers(page, extensionId);
  await putSetting(page, 'onboardingDone', [
    ...['resume', 'ai', 'profile', 'answers', 'pin', 'practice'],
  ]);
  await page.goto('about:blank');
  await atSet(page, extensionId);
  await expect(made(page)).toHaveText(['A practice formFilled', 'Saved answers2']);
  await expect(page.getByRole('region', { name: 'Left for later' })).toHaveCount(0);
});

test('their paper and its stamp are whole in the window beside the words, and the way on is in sight', async ({
  page,
  extensionId,
}) => {
  await withResumeAndAnswers(page, extensionId);
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height });
    await atSet(page, extensionId);
    await settled(page);
    const words = await page.getByRole('heading', { level: 1 }).boundingBox();
    const on = await page.getByRole('button', { name: 'Open the dashboard' }).boundingBox();
    if (words === null || on === null) throw new Error('Not on screen.');
    expect(on.y + on.height).toBeLessThanOrEqual(height);
    for (const part of [ownPaper(page), stamp(page)]) {
      const box = await part.boundingBox();
      if (box === null) throw new Error('Not on screen.');
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(box.x).toBeGreaterThanOrEqual(words.x + words.width / 2);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
  }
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
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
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
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await dropResume(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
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
  await page.getByRole('button', { name: 'Open the dashboard' }).click();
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

test('in a narrow window each step left is a whole sheet under the words, none cut off', async ({
  page,
  extensionId,
}) => {
  await atSet(page, extensionId);
  await expect(passed(page)).toHaveCount(6);
  const heading = page.getByRole('heading', { level: 1 });
  for (const width of [700, 414]) {
    await page.setViewportSize({ width, height: 896 });
    await expect(async () => {
      const words = await heading.boundingBox();
      if (words === null) throw new Error('Not on screen.');
      for (const sheet of await passed(page).all()) {
        const box = await sheet.boundingBox();
        if (box === null) throw new Error('Not on screen.');
        expect(box.y).toBeGreaterThan(words.y + words.height);
        expect(box.x).toBeGreaterThanOrEqual(words.x - 1);
        expect(box.x + box.width).toBeLessThanOrEqual(width - words.x + 1);
        expect(await sheet.evaluate((each) => each.scrollWidth <= each.clientWidth)).toBe(true);
      }
    }).toPass();
  }
});

test('with no resume yet it says they’re in, over a blank paper, and what a resume is for', async ({
  page,
  extensionId,
}) => {
  await atSet(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re in.');
  await expect(
    page.getByText('Add your resume when you’re ready, and fillfree fills your forms from it.'),
  ).toBeVisible();
  // Nothing was made, so nothing is stamped.
  await expect(stamp(page)).toHaveCount(0);
  await expect(made(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Add it: Your resume' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`chrome-extension://${extensionId}/dashboard.html`));
});

test('a resume still being read as they reach the end doesn’t hold it up: their paper fills as it’s read', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await dropResume(page);
  await page.evaluate(() => {
    location.hash = '#/set';
  });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re set.');
  await expect(page.getByRole('button', { name: 'Open the dashboard' })).toBeVisible();
  await expect(ownPaper(page)).not.toContainText('Alex Rivera');
  await releaseReads(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re set, Alex.');
  await expect(ownPaper(page)).toContainText('Alex Rivera');
});

test('a resume that couldn’t be read by the end is said there, with the way to give another', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await dropFile(page, {
    name: 'resume.pdf',
    type: 'application/pdf',
    bytes: Buffer.from('%PDF-1.7 and nothing else'),
  });
  await page.evaluate(() => {
    location.hash = '#/set';
  });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re set.');
  await releaseReads(page);
  await expect(page.getByRole('alert')).toHaveText('fillfree couldn’t read your resume.');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re in.');
  await expect(page.getByRole('link', { name: 'Try another file' })).toBeVisible();
});

test('the biggest moment plays as it appears', async ({ page, extensionId }) => {
  await withMotion(page);
  await withResumeAndAnswers(page, extensionId);
  await atSet(page, extensionId);
  // SPEC 4.1: "set" gets the highlighter, the stamp lands on their paper, and what setup made comes
  // out from behind it.
  await expect(made(page)).toHaveCount(1);
  expect(await playing(page, 'highlight-sweep')).toBe(1);
  expect(await playing(page, '_stamp_')).toBe(1);
  expect(await playing(page, '_comes-out_')).toBe(1);
});

test('its words lead, their paper there with them, and the highlight and the button are in by 400 ms', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await withResumeAndAnswers(page, extensionId);
  await atSet(page, extensionId);
  /** Every animation the screen came with, held `ms` after it set off. */
  const held = (ms: number) =>
    page.evaluate((time) => {
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = time;
      }
    }, ms);
  const title = page.getByRole('heading', { level: 1 });
  // From the first frame there's their name, and their paper under it: never a bare page.
  await held(0);
  expect(await shown(title)).toBe(1);
  expect(await shown(ownPaper(page))).toBe(1);
  await held(400);
  expect(
    await shown(page.getByRole('button', { name: 'Open the dashboard' })),
  ).toBeGreaterThanOrEqual(0.75);
  // The highlight sets off at 300 ms and is most of the way across 300 ms after that.
  await held(600);
  const highlight = await title
    .locator('[data-sweep]')
    .evaluate((word) => new DOMMatrix(getComputedStyle(word, '::before').transform).a);
  expect(highlight).toBeGreaterThanOrEqual(0.5);
});

test('with reduced motion it is all there at once, the stamp too', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await withResumeAndAnswers(page, extensionId);
  await atSet(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re set, Alex.');
  await expect(page.getByText('2 answers saved. You won’t type these again.')).toBeVisible();
  await expect(stamp(page)).toBeVisible();
  expect(await playing(page, '_stamp_|_comes|highlight')).toBe(0);
});
