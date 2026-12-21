import type { Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { giveResume, holdReads, MORE_ABOUT_YOU as MORE, releaseReads } from './onboarding-steps';

/* What setup has given fillfree so far, beside the title from step 1 on (SPEC 4.1): the resume read
   as it goes, the AI, and the steps to come. */

test.use({ viewport: { width: 1280, height: 800 } });

const open = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
};

const soFar = (page: Page) => page.getByRole('region', { name: 'So far' });

/** The record whole, on "you're set". */
const record = (page: Page) => page.getByRole('region', { name: 'Your setup' });

/** A row's words as shown, by its label: So far's, or the record's. */
const row = (page: Page, label: string, form = soFar(page)) =>
  form.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('+ dd');

/** The row of the step on screen, by its label: the form is beside every step from 1 to 5. */
const current = (page: Page) => soFar(page).locator('[data-current] > dt');

const giveBroken = (page: Page) =>
  page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(4000, 0x41)]),
    });

test('on step 1, beside the title: the resume to add, then read and counted', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await expect(row(page, 'Resume')).toHaveText('To add');
  await expect(row(page, 'AI')).toHaveText('To pick');
  await expect(current(page)).toHaveText('Resume');
  // No title or count of its own: the bar's "Step 1 of 6" is the one count on screen.
  await expect(soFar(page).getByText(/So far|of 6/)).toHaveCount(0);
  await expect(page.getByText('Step 1 of 6', { exact: false })).toBeVisible();
  const box = await soFar(page).boundingBox();
  const lead = await page.getByRole('main').locator('h1 + p').boundingBox();
  const title = await page.getByRole('heading', { level: 1 }).boundingBox();
  expect(box?.x).toBeGreaterThan((lead?.x ?? 0) + (lead?.width ?? 0));
  expect(Math.abs((box?.y ?? 0) - (title?.y ?? 0))).toBeLessThanOrEqual(8);

  // Read, it's counted; the box under the title says it aloud, so the form doesn't too.
  await giveResume(page);
  await expect(row(page, 'Resume')).toHaveText('2 roles · 1 degree · 4 skills');
  await expect(soFar(page).locator('[data-state="done"]')).toHaveCount(1);
  await expect(page.getByRole('status')).toHaveCount(1);
});

test('on step 1, a read that failed says so with no way back: the box under the title has one', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await giveBroken(page);
  await expect(row(page, 'Resume')).toHaveText('Couldn’t read it');
  await expect(soFar(page).getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose a different file' })).toBeVisible();
});

test('says on step 2 what the resume read found, beside the title, and what’s still to come', async ({
  page,
  extensionId,
}) => {
  await open(page, extensionId);
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();

  await expect(soFar(page).getByRole('status')).toHaveText(
    'Resume read: 2 roles, 1 degree and 4 skills',
  );
  await expect(row(page, 'Resume')).toHaveText('2 roles · 1 degree · 4 skills');
  // The rest are to come, the step on screen among them, each saying what's to come.
  for (const [label, words] of [
    ['AI', 'To pick'],
    ['Profile', 'To check'],
    ['Answers', 'To answer'],
    ['Toolbar', 'To pin'],
    ['Practice', 'To try'],
  ] as const) {
    await expect(row(page, label)).toHaveText(words);
  }
  await expect(current(page)).toHaveText('AI');

  // Beside the title and its lead, and above the choices, so it never pushes the step down.
  const box = await soFar(page).boundingBox();
  const lead = await page.getByRole('main').locator('h1 + p').boundingBox();
  const cards = await page.getByRole('group', { name: 'Your ChatGPT plan' }).boundingBox();
  expect(box?.x).toBeGreaterThan((lead?.x ?? 0) + (lead?.width ?? 0));
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(cards?.y ?? 0);
  const title = await page.getByRole('heading', { level: 1 }).boundingBox();
  expect(Math.abs((box?.y ?? 0) - (title?.y ?? 0))).toBeLessThanOrEqual(8);
});

test('read on step 1, the resume’s row on step 2 is settled: nothing played again', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await open(page, extensionId);
  await giveResume(page);
  // They saw it read on step 1 ("Read. Found 2 roles…"), so step 2 doesn't roll it up again.
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(current(page)).toHaveText('AI');
  await expect(row(page, 'Resume')).toHaveText('2 roles · 1 degree · 4 skills');
  expect(
    await row(page, 'Resume').evaluate((words) => words.getAnimations({ subtree: true }).length),
  ).toBe(0);
});

test('read once they’ve gone on, the counts roll up on the highlighter, each with its own noun', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await holdReads(page);
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  // Every state of the row's words from when the read is done, as the person sees them roll up.
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(globalThis, { seen });
    new MutationObserver(() => {
      const words = document.querySelector('dd[data-status="read"]');
      if (words !== null) seen.push(words.textContent);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(soFar(page).getByRole('status')).toHaveText('Reading your resume');
  await releaseReads(page);
  await expect(row(page, 'Resume')).toHaveText('2 roles · 1 degree · 4 skills');
  await expect(row(page, 'Resume').locator('[data-sweep]')).toHaveCount(1);
  const seen = await page.evaluate(() => (globalThis as unknown as { seen: string[] }).seen);
  // It rolled, and never said "1 roles" or "0 degree" on its way.
  expect(new Set(seen).size).toBeGreaterThan(2);
  for (const words of seen) {
    for (const [, count, plural] of words.matchAll(/(\d+) (?:role|degree|skill)(s?)(?![a-z])/g)) {
      expect(plural === 's', words).toBe(count !== '1');
    }
  }
});

test('while the resume is read, its row holds the highlighter running over its bar', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  await page.getByRole('button', { name: 'continue' }).click();

  await expect(soFar(page).getByRole('status')).toHaveText('Reading your resume');
  await expect(row(page, 'Resume')).toHaveText('Reading');
  const ink = row(page, 'Resume').locator('[aria-hidden="true"] > span');
  await expect(ink).toHaveCount(1);
  expect(await ink.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(
    'rgba(0, 0, 0, 0)',
  );
  await releaseReads(page);
  await expect(soFar(page).getByRole('status')).toHaveText(
    'Resume read: 2 roles, 1 degree and 4 skills',
  );
});

test("says when it couldn't read the resume after the person went on, with a way back", async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  await giveBroken(page);
  await page.getByRole('button', { name: 'continue' }).click();

  await expect(soFar(page).getByRole('status')).toHaveText('Reading your resume');
  await releaseReads(page);
  await expect(soFar(page).getByRole('status')).toHaveText('Couldn’t read your resume');
  await expect(row(page, 'Resume')).toHaveText('Couldn’t read it · Try another');
  await soFar(page).getByRole('link', { name: 'Try another resume' }).click();
  await expect(page).toHaveURL(/#\/resume$/);
});

test('a read still going when they reach “you’re set” is waited for: the record says what it found', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  await expect(row(page, 'Resume')).toHaveText('Reading');
  await page.evaluate(() => {
    location.hash = '#/set';
  });
  await releaseReads(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(row(page, 'Resume', record(page))).toHaveText('2 roles · 1 degree · 4 skills');
});

test('a read that outlasts the wait doesn’t hold “you’re set” back: the record shows it as it goes', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');
  await expect(row(page, 'Resume')).toHaveText('Reading');
  await page.evaluate(() => {
    location.hash = '#/set';
  });
  // The reader still held: the screen comes up all the same, its way on there.
  await expect(page.getByRole('button', { name: 'open the dashboard' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(row(page, 'Resume', record(page))).toHaveText('Reading');
  await releaseReads(page);
  await expect(row(page, 'Resume', record(page))).toHaveText('2 roles · 1 degree · 4 skills');
});

test('a read that failed is said on “you’re set” as it went, not as passed over', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await open(page, extensionId);
  await giveBroken(page);
  await expect(row(page, 'Resume')).toHaveText('Reading');
  await page.evaluate(() => {
    location.hash = '#/set';
  });
  await releaseReads(page);
  await expect(row(page, 'Resume', record(page))).toHaveText('Couldn’t read it');
});

test('says “Not now” for a resume passed over', async ({ page, extensionId }) => {
  await open(page, extensionId);
  await page.getByRole('button', { name: 'Go on without a resume' }).click();
  await expect(page).toHaveURL(/#\/ai$/);
  await expect(row(page, 'Resume')).toHaveText('Not now');
  await expect(soFar(page).getByRole('status')).toHaveText('');
});

test('in a narrow window, it’s heard and not seen', async ({ page, extensionId }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await open(page, extensionId);
  await giveResume(page);
  await page.getByRole('button', { name: 'continue' }).click();

  await expect(soFar(page).getByRole('status')).toHaveText(
    'Resume read: 2 roles, 1 degree and 4 skills',
  );
  expect((await soFar(page).boundingBox())?.width).toBeLessThanOrEqual(1);
  // It takes no room: the choices sit under the lead as they do with nothing beside it.
  const lead = await page.getByRole('main').locator('h1 + p').boundingBox();
  const cards = await page.getByRole('group', { name: 'Your ChatGPT plan' }).boundingBox();
  const gap = (cards?.y ?? 0) - ((lead?.y ?? 0) + (lead?.height ?? 0));
  await page.goto('about:blank');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html?from=settings#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  const visitLead = await page.getByRole('main').locator('h1 + p').boundingBox();
  const visitCards = await page.getByRole('group', { name: 'Your ChatGPT plan' }).boundingBox();
  expect(gap).toBe((visitCards?.y ?? 0) - ((visitLead?.y ?? 0) + (visitLead?.height ?? 0)));
});

// Its own test, so no resume is stored from before: one that loads while the file is given redraws
// the input and loses it.
test('in a narrow window, a read that failed is seen: the resume’s row alone, with its way back', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await holdReads(page);
  await open(page, extensionId);
  await giveBroken(page);
  await page.getByRole('button', { name: 'continue' }).click();
  await releaseReads(page);
  await expect(row(page, 'Resume')).toBeVisible();
  await expect(row(page, 'Resume')).toHaveText('Couldn’t read it · Try another');
  await expect(row(page, 'AI')).toBeHidden();
  await expect(row(page, 'Practice')).toBeHidden();
});

/** The space between the title and its lead, and how tall the title is. */
const titleAndLead = async (page: Page) => {
  const title = await page.getByRole('heading', { level: 1 }).boundingBox();
  const lead = await page.getByRole('main').locator('h1 + p').boundingBox();
  return {
    gap: Math.round((lead?.y ?? 0) - (title?.y ?? 0) - (title?.height ?? 0)),
    height: Math.round(title?.height ?? 0),
  };
};

test('on the steps after, it says what each gave as it’s finished, beside each title', async ({
  page,
  extensionId,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const question = (name: string) => page.getByRole('heading', { level: 2, name });
  await open(page, extensionId);
  await giveResume(page);
  await button('Continue').click();
  await expect(current(page)).toHaveText('AI');
  await expect(row(page, 'AI')).toHaveText('To pick');
  const onAi = await titleAndLead(page);
  await button('Go on without AI').click();

  // Check your profile: no AI for now, and this step to come.
  await expect(page).toHaveURL(/#\/profile$/);
  await expect(row(page, 'AI')).toHaveText('Not now');
  await expect(row(page, 'Profile')).toHaveText('To check');
  await expect(current(page)).toHaveText('Profile');
  // Taller than the title and a one-line lead, it takes its room under the lead, not between.
  const onProfile = await titleAndLead(page);
  expect(onProfile.gap).toBe(onAi.gap);

  // Answer once: the profile checked; the answers counted once they're all done, as news.
  await button('Looks right').click();
  await expect(question('Where can you already work?')).toBeVisible();
  await expect(row(page, 'Profile')).toHaveText('Checked');
  await expect(row(page, 'Answers')).toHaveText('To answer');
  // The longest title keeps its one line beside it, as the others do.
  expect((await titleAndLead(page)).height).toBe(onProfile.height);
  await page
    .getByRole('radiogroup', { name: 'United States' })
    .getByText('No sponsorship needed')
    .click();
  await button('Save').click();
  // Every state of the answers row from here on, and whether it was sweeping in.
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(globalThis, { seen });
    const words = () =>
      [...document.querySelectorAll('dt')].find((label) => label.textContent === 'Answers')
        ?.nextElementSibling;
    new MutationObserver(() => {
      const row = words();
      if (row)
        seen.push(`${row.textContent}|${String(row.querySelector('[data-sweep]') !== null)}`);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  for (const [asked, key, next] of [
    ['And everywhere else?', '1', 'Would you move for a job?'],
    ['Would you move for a job?', '1', 'When could you start?'],
    ['When could you start?', '3', 'What salary are you after?'],
    ['What salary are you after?', '1', 'How do you describe your gender?'],
    ['How do you describe your gender?', '4', 'Which of these describe you?'],
    ['Which of these describe you?', '8', 'Do you have a disability?'],
    ['Do you have a disability?', '2', 'Are you a veteran?'],
    ['Are you a veteran?', '2', MORE],
    [MORE, '2', 'That’s all of them.'],
  ] as const) {
    await expect(question(asked)).toBeFocused();
    await page.keyboard.press(key);
    await expect(question(next)).toBeVisible();
  }
  await expect(row(page, 'Answers')).toHaveText('13 saved');
  await expect(row(page, 'Answers').locator('[data-sweep]')).toHaveCount(1);
  // To come until the step is done, then the count: never "Not now", nor a count that's not yet
  // the step's.
  const seen = await page.evaluate(() => (globalThis as unknown as { seen: string[] }).seen);
  expect(new Set(seen)).toEqual(new Set(['To answer|false', '13 saved|true']));

  // Pin it: what came before, settled, and the toolbar to come.
  await button('Continue').click();
  await expect(page.getByRole('list', { name: 'How to pin fillfree' })).toBeVisible();
  await expect(row(page, 'Answers')).toHaveText('13 saved');
  await expect(soFar(page).locator('[data-sweep]')).toHaveCount(0);
  await expect(row(page, 'Toolbar')).toHaveText('To pin');
  await expect(current(page)).toHaveText('Toolbar');
  // The practice run after it, still to try: its step has its side panel instead of So far.
  await expect(row(page, 'Practice')).toHaveText('To try');
});

test('isn’t there on a visit from settings, only on first setup', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html?from=settings#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('group', { name: 'Your ChatGPT plan' })).toBeVisible();
  await expect(soFar(page)).toHaveCount(0);
  // Nor on a visit to add a resume, from Profiles.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html?from=profiles#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();
  await expect(soFar(page)).toHaveCount(0);
});
