import type { Locator, Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import {
  giveResume,
  MORE_ABOUT_YOU as MORE,
  putSetting,
  settled,
  storedSetting,
} from './onboarding-steps';
import { readStore } from './storage';

/*
 * Onboarding's "answer once" (SPEC 4.1, step 5): the questions fillfree never guesses, one card at a
 * time, each answer saved on the answer bank's first shelf and listed beside the card.
 */

// A start date is written in the browser's language: American English, pinned so what's checked
// doesn't hang on the machine's.
test.use({ locale: 'en-US' });

/**
 * The step with where they can already work said, nowhere, and everywhere else left for a form, as
 * its other cards' tests need.
 */
async function atAnswers(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/answers`);
  await putSetting(page, 'workIn', []);
  await putSetting(page, 'answersAskLater', ['elsewhere']);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  // The heading takes focus before the step has read what's saved, and the card, with the number
  // keys its pills listen for, shows only once it has: a key pressed before then answers nothing.
  await expect(
    page.getByRole('heading', { level: 2, name: 'Would you move for a job?' }),
  ).toBeVisible();
}

/** The standing answers the bank holds, with their words. */
async function stored(page: Page) {
  const keys = ((await readStore(page, 'fillfree', 'bank')) ?? []) as string[];
  const entries = (await Promise.all(
    keys.map((key) => readStore(page, 'fillfree', 'bank', key)),
  )) as { standing: unknown; words: string }[];
  return entries.map(({ standing, words }) => ({ standing, words }));
}

const question = (page: Page, name: string) => page.getByRole('heading', { level: 2, name });

test('answers each question by press or number, one card at a time, and lists what it saved', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('answer once, never again.');
  // Up front, what the step costs.
  await expect(
    page.getByText(
      'fillfree never guesses these. Most take one choice. Skip any, and it’ll ask when one comes up.',
    ),
  ).toBeVisible();
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('heading')).toHaveText('Saved · 0 of 12');
  // The count is the step's one number: in the page's ink at its own type, not a caption's.
  expect(
    await saved.getByRole('heading').evaluate((count) => {
      const like = document.createElement('span');
      like.style.color = 'var(--panel-text)';
      like.style.font = 'var(--type-answers-count)';
      count.after(like);
      const [own, wanted] = [getComputedStyle(count), getComputedStyle(like)];
      const same = own.color === wanted.color && own.font === wanted.font;
      like.remove();
      return same;
    }),
  ).toBe(true);
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  await expect(page.getByText('Press 1 or 2', { exact: true })).toBeVisible();

  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(saved.getByRole('listitem')).toHaveText(['Moving for a job · Open to it']);
  await expect(page.getByRole('status').filter({ hasText: 'Saved:' })).toHaveText(
    'Saved: Moving for a job, Open to it.',
  );
  await expect(
    page.getByRole('group', { name: 'When could you start?' }).getByRole('button'),
  ).toHaveText(['1Right away', '2In two weeks', '3In a month', '4Pick a date']);
  await page.getByRole('button', { name: 'In a month' }).click();

  for (const [asked, key] of [
    ['What salary are you after?', '1'],
    ['How do you describe your gender?', '4'],
    ['Which of these describe you?', '8'],
    ['Do you have a disability?', '2'],
    ['Are you a veteran?', '2'],
    [MORE, '1'],
    ['How do you describe your sexual orientation?', '1'],
    ['Are you transgender?', '2'],
    ['What is your religion or belief?', '1'],
    ['What are your pronouns?', '4'],
  ] as const) {
    await expect(question(page, asked)).toBeFocused();
    await page.keyboard.press(key);
  }

  await expect(question(page, 'That’s all of them.')).toBeFocused();
  // Every question answered, the title says so, and the lead stops telling how to answer (DESIGN, "A
  // step's words once it's done").
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your answers are saved.');
  await expect(
    page.getByText(
      'fillfree never guesses these. You can change any answer here, or in Settings later.',
    ),
  ).toBeVisible();
  await expect(page.getByText(/Most take one choice/u)).toHaveCount(0);
  // Said once, under the card, not again in it.
  await expect(page.getByText('fillfree uses each one only when a form asks for it.')).toHaveCount(
    0,
  );
  await expect(page.getByText(/each is used only where a form asks for it\./)).toHaveCount(1);
  await expect(saved.getByRole('heading')).toHaveText('Saved · 11 of 12');
  await expect(saved.getByRole('listitem')).toHaveText([
    'Moving for a job · Open to it',
    'Start date · In a month',
    'Salary · Decide per job',
    'Gender · Prefer not to say',
    'Ethnicity · Prefer not to say',
    'Disability · No',
    'Veteran status · No',
    'Sexual orientation · Straight',
    'Transgender · No',
    'Religion · No religion',
    'Pronouns · Prefer not to say',
  ]);
  expect(await stored(page)).toEqual(
    expect.arrayContaining([
      { standing: { topic: 'moving', choice: 'yes' }, words: 'Open to it' },
      { standing: { topic: 'start', choice: 'month', date: null }, words: 'In a month' },
      { standing: { topic: 'gender', choice: 'not-say' }, words: 'Prefer not to say' },
    ]),
  );

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/#\/pin$/);
  expect(await storedSetting(page, 'onboardingDone')).toContain('answers');
});

test('with nothing saved, “Skip the rest” is the one way on; once one is, “Continue” joins it', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await expect(page.getByRole('heading', { name: /^Saved/ })).toHaveText(/^Saved\u00a0· 0 of/);
  await expect(page.getByRole('button', { name: 'Skip the rest' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toHaveCount(0);
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip the rest' })).toBeVisible();
});

test('a second key while an answer saves answers nothing more, and the next card takes it', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.keyboard.press('2');
  await page.keyboard.press('1');
  // The moving card keeps its first answer: the quick "1" went nowhere, or to the next card.
  await expect
    .poll(async () =>
      (await stored(page)).filter(
        ({ standing }) => (standing as { topic: string }).topic === 'moving',
      ),
    )
    .toEqual([{ standing: { topic: 'moving', choice: 'no' }, words: 'No' }]);
  await expect(
    page
      .getByRole('region', { name: /^Saved/ })
      .getByRole('listitem')
      .first(),
  ).toHaveText('Moving for a job · No');
});

test('coming back shows what was saved and the next question; going on early leaves the step', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.keyboard.press('2');
  await expect(question(page, 'When could you start?')).toBeFocused();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('listitem')).toHaveText(['Moving for a job · No']);
  await expect(question(page, 'When could you start?')).toBeVisible();

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/#\/pin$/);
  expect((await storedSetting(page, 'onboardingDone')) ?? []).not.toContain('answers');
});

test('a question asked later goes, saves nothing, and its card doesn’t come back', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.getByRole('button', { name: 'Ask me when it comes up' }).click();
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'fillfree will ask' })).toHaveText(
    'Moving for a job: fillfree will ask when a form does.',
  );
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('listitem')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(question(page, 'When could you start?')).toBeVisible();
  expect(await storedSetting(page, 'answersAskLater')).toEqual(['elsewhere', 'moving']);
  expect(await stored(page)).toEqual([]);
});

test('"skip the rest" leaves each open question for a form, and finishes the step', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await page.getByRole('button', { name: 'Skip the rest' }).click();

  await expect(page).toHaveURL(/#\/pin$/);
  expect(await storedSetting(page, 'onboardingDone')).toContain('answers');
  expect(await storedSetting(page, 'answersAskLater')).toEqual([
    'elsewhere',
    'start',
    'salary',
    'gender',
    'ethnicity',
    'disability',
    'veteran',
    'orientation',
    'transgender',
    'religion',
    'pronouns',
  ]);
});

test('"prefer not to say to all of these" answers the self-ID questions most forms ask, ethnicity too', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.keyboard.press('2');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await page.keyboard.press('1');
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  await page.keyboard.press('1');
  await expect(question(page, 'How do you describe your gender?')).toBeFocused();
  await page.getByRole('button', { name: 'Prefer not to say to all of these' }).click();

  // The rest are asked on a card of their own.
  await expect(question(page, MORE)).toBeFocused();
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('heading')).toHaveText('Saved · 7 of 12');
  await expect(saved.getByRole('listitem')).toHaveText([
    'Moving for a job · No',
    'Start date · Right away',
    'Salary · Decide per job',
    'Gender · Prefer not to say',
    'Ethnicity · Prefer not to say',
    'Disability · Prefer not to say',
    'Veteran status · Prefer not to say',
  ]);
  expect(await stored(page)).toEqual(
    expect.arrayContaining([
      { standing: { topic: 'ethnicity', choice: 'not-say' }, words: 'Prefer not to say' },
    ]),
  );
  // It's only on the self-ID cards: "More about you" has a pill of its own for it.
  await page.reload();
  await expect(question(page, MORE)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Prefer not to say to all of these' })).toHaveCount(
    0,
  );
});

/** Why each self-ID question is asked, on its card. */
const WHY = 'Job forms ask this as a voluntary question. fillfree never shows it to an AI.';

test('each self-ID question says why it’s asked, under its answers and over the way to decline them all', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.keyboard.press('2');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await page.keyboard.press('1');
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  // Salary isn't one of them: it has its own line.
  await expect(page.getByText(WHY, { exact: true })).toHaveCount(0);
  await page.keyboard.press('1');

  const decline = page.getByRole('button', { name: 'Prefer not to say to all of these' });
  for (const [asked, answers] of [
    [
      'How do you describe your gender?',
      page.getByRole('group', { name: 'How do you describe your gender?' }),
    ],
    // Ethnicity's groups are ticked, then saved.
    ['Which of these describe you?', page.getByRole('button', { name: 'Save', exact: true })],
  ] as const) {
    await expect(question(page, asked)).toBeFocused();
    // The card answered goes as the next lands: measured once it's the only one.
    await expect(page.getByText(WHY, { exact: true })).toHaveCount(1);
    const [above, why, below] = await Promise.all([
      answers.boundingBox(),
      page.getByText(WHY, { exact: true }).boundingBox(),
      decline.boundingBox(),
    ]);
    if (above === null || why === null || below === null) throw new Error(`${asked} isn’t drawn.`);
    expect(why.y, asked).toBeGreaterThanOrEqual(above.y + above.height);
    expect(why.y + why.height, asked).toBeLessThanOrEqual(below.y);
    // On to the next: the gender card's first answer.
    if (asked === 'How do you describe your gender?') await page.keyboard.press('1');
  }
});

/** The step at "More about you": the questions before it answered, the self-ID ones declined. */
async function atMore(page: Page, extensionId: string) {
  await atAnswers(page, extensionId);
  await page.keyboard.press('1');
  for (const asked of ['When could you start?', 'What salary are you after?']) {
    await expect(question(page, asked)).toBeFocused();
    await page.keyboard.press('1');
  }
  await expect(question(page, 'How do you describe your gender?')).toBeFocused();
  await page.getByRole('button', { name: 'Prefer not to say to all of these' }).click();
  await expect(question(page, MORE)).toBeFocused();
  // The card answered before it has gone, with its keys.
  await expect(page.locator('[inert]')).toHaveCount(0);
}

/** The answers saved before "More about you", as `atMore` gives them. */
const BEFORE_MORE = [
  'Moving for a job · Open to it',
  'Start date · Right away',
  'Salary · Decide per job',
  'Gender · Prefer not to say',
  'Ethnicity · Prefer not to say',
  'Disability · Prefer not to say',
  'Veteran status · Prefer not to say',
];

test('asks the self-ID questions fewer forms ask as one card, then, answered now, a card each', async ({
  page,
  extensionId,
}) => {
  await atMore(page, extensionId);
  await expect(
    page.getByText('fillfree fills them only where a form asks, and never shows them to an AI.'),
  ).toBeVisible();
  await expect(page.getByText('Press 1 or 2', { exact: true })).toBeVisible();
  // Until it's answered, the four are one row still to answer, counted as the four they are.
  const still = page.getByRole('list', { name: 'Still to answer' });
  await expect(still.getByRole('listitem')).toHaveText(['More about you · 4']);
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('heading')).toHaveText('Saved · 7 of 12');

  // "Answer them now" saves nothing, and brings their cards, each its own row: the count's total
  // stays as it was.
  await page.keyboard.press('1');
  await expect(question(page, 'How do you describe your sexual orientation?')).toBeFocused();
  await expect(still.getByRole('listitem')).toHaveText([
    'Sexual orientation',
    'Transgender',
    'Religion',
    'Pronouns',
  ]);
  await expect(saved.getByRole('heading')).toHaveText('Saved · 7 of 12');
  await expect(saved.getByRole('listitem')).toHaveText(BEFORE_MORE);
  const notHere = 'Not here? “Ask me when it comes up” lets you answer each form in its own words.';
  await expect(page.getByText(notHere)).toBeVisible();
  await expect(page.getByText('Press 1 to 8', { exact: true })).toBeVisible();
  await page.keyboard.press('3');

  // A yes-or-no question has no such note.
  await expect(question(page, 'Are you transgender?')).toBeFocused();
  await expect(page.getByText(notHere)).toHaveCount(0);
  // Its "prefer not to say to all of these" answers those of the four still open.
  await page.getByRole('button', { name: 'Prefer not to say to all of these' }).click();
  await expect(question(page, 'That’s all of them.')).toBeFocused();
  await expect(saved.getByRole('heading')).toHaveText('Saved · 11 of 12');
  await expect(saved.getByRole('listitem')).toHaveText([
    ...BEFORE_MORE,
    'Sexual orientation · Lesbian',
    'Transgender · Prefer not to say',
    'Religion · Prefer not to say',
    'Pronouns · Prefer not to say',
  ]);
  expect(await stored(page)).toEqual(
    expect.arrayContaining([
      { standing: { topic: 'orientation', choice: 'lesbian' }, words: 'Lesbian' },
      { standing: { topic: 'religion', choice: 'not-say' }, words: 'Prefer not to say' },
    ]),
  );
});

test('on a visit that starts at “More about you”, “Answer them now” takes focus to the first of the four', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/answers`);
  await putSetting(page, 'workIn', []);
  await putSetting(page, 'answersAskLater', [
    'elsewhere',
    'moving',
    'start',
    'salary',
    'gender',
    'ethnicity',
    'disability',
    'veteran',
  ]);
  await page.reload();
  await expect(question(page, MORE)).toBeVisible();
  await page.keyboard.press('1');
  await expect(question(page, 'How do you describe your sexual orientation?')).toBeFocused();
});

test('“More about you” can wait for a form: the four are left, and counted as four', async ({
  page,
  extensionId,
}) => {
  await atMore(page, extensionId);
  await page.getByRole('button', { name: 'Ask me when it comes up' }).click();

  await expect(question(page, 'That’s all of them.')).toBeFocused();
  await expect(page.getByRole('heading', { name: /^Saved/ })).toHaveText('Saved · 7 of 12');
  expect(await storedSetting(page, 'answersAskLater')).toEqual([
    'elsewhere',
    'orientation',
    'transgender',
    'religion',
    'pronouns',
  ]);
  // Left, it doesn't come back.
  await page.reload();
  await expect(question(page, 'That’s all of them.')).toBeVisible();
});

test('a question left for a form stays left: “Prefer not to say to all of these” passes it by, and one of the four left on its own asks the rest a card each', async ({
  page,
  extensionId,
}) => {
  // As a visit before left it: gender left for a form, and after "Answer them now", orientation.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/answers`);
  await putSetting(page, 'workIn', []);
  await putSetting(page, 'answersAskLater', [
    'elsewhere',
    'moving',
    'start',
    'salary',
    'gender',
    'orientation',
  ]);
  await page.reload();
  const decline = page.getByRole('button', { name: 'Prefer not to say to all of these' });

  await expect(question(page, 'Which of these describe you?')).toBeVisible();
  await decline.click();
  await expect(question(page, 'Are you transgender?')).toBeFocused();
  const still = page.getByRole('list', { name: 'Still to answer' });
  await expect(still.getByRole('listitem')).toHaveText(['Transgender', 'Religion', 'Pronouns']);
  await decline.click();

  await expect(question(page, 'That’s all of them.')).toBeFocused();
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('heading')).toHaveText('Saved · 6 of 12');
  // Gender and orientation are still the forms' to ask, with nothing saved for them.
  const kept = (await stored(page)).map(({ standing }) => standing);
  expect(kept).toHaveLength(6);
  expect(kept).toEqual(
    expect.arrayContaining(
      ['ethnicity', 'disability', 'veteran', 'transgender', 'religion', 'pronouns'].map(
        (topic) => ({ topic, choice: 'not-say' }),
      ),
    ),
  );
  expect(await storedSetting(page, 'answersAskLater')).toEqual(
    expect.arrayContaining(['gender', 'orientation']),
  );
});

test('opened from settings’ “Saved answers”, it asks what isn’t answered yet and leads back there', async ({
  page,
  extensionId,
}) => {
  // Set up before ethnicity and the rest of self-ID were asked: everything else answered or left.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/applying`);
  await putSetting(page, 'workIn', []);
  await putSetting(page, 'answersAskLater', [
    'elsewhere',
    'moving',
    'start',
    'salary',
    'gender',
    'disability',
    'veteran',
  ]);
  await page.reload();
  const section = page.getByRole('region', { name: 'Saved answers' });
  await expect(section.getByText('1 of 13 answered, 7 left for a form to ask')).toBeVisible();
  await section.getByRole('link', { name: 'Answer the rest' }).click();

  await expect(question(page, 'Which of these describe you?')).toBeVisible();
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'Back to settings' }),
  ).toBeVisible();
  await page.keyboard.press('8');
  await expect(question(page, MORE)).toBeFocused();
  await page.getByRole('button', { name: 'Ask me when it comes up' }).click();
  await expect(question(page, 'That’s all of them.')).toBeFocused();
  await page
    .getByRole('region', { name: 'That’s all of them.' })
    .getByRole('button', { name: 'Back to settings' })
    .click();

  await expect(page).toHaveURL(/dashboard\.html#\/settings\/applying$/);
  // Each is answered or left now, so there's no rest to ask for.
  await expect(section.getByRole('link', { name: 'See and change them' })).toBeVisible();
  await expect(section.getByText('2 of 13 answered, 11 left for a form to ask')).toBeVisible();
});

test('“Prefer not to say to all of these” shows only where it answers more than the card’s own question', async ({
  page,
  extensionId,
}) => {
  // Ethnicity the one question of its group still open, and pronouns of the four.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/answers`);
  await putSetting(page, 'workIn', []);
  await putSetting(page, 'answersAskLater', [
    'elsewhere',
    'moving',
    'start',
    'salary',
    'gender',
    'disability',
    'veteran',
    'orientation',
    'transgender',
    'religion',
  ]);
  await page.reload();
  const decline = page.getByText('Prefer not to say to all of these');

  await expect(question(page, 'Which of these describe you?')).toBeVisible();
  await expect(decline).toHaveCount(0);
  await page.keyboard.press('1');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  // The card answered stays a moment as it was, without it too: read once, as it fades.
  const still = await page.locator('[inert]').evaluate((node) => node.textContent);
  expect(still).toContain('Which of these describe you?');
  expect(still).not.toContain('Prefer not to say to all of these');

  await expect(question(page, 'What are your pronouns?')).toBeFocused();
  await expect(decline).toHaveCount(0);
});

test('asks ethnicity as groups to tick, all that apply, saved with “Save”, and brings them back ticked to change', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.keyboard.press('1');
  for (const [asked, key] of [
    ['When could you start?', '3'],
    ['What salary are you after?', '1'],
    ['How do you describe your gender?', '4'],
  ] as const) {
    await expect(question(page, asked)).toBeFocused();
    await page.keyboard.press(key);
  }
  const asked = 'Which of these describe you?';
  await expect(question(page, asked)).toBeFocused();
  await expect(page.getByText('Press 1 to 8, then Save', { exact: true })).toBeVisible();
  const groups = page.getByRole('group', { name: asked });
  const save = page.getByRole('button', { name: 'Save', exact: true });

  // With nothing ticked, "Save" says what to do and saves nothing.
  await save.click();
  await expect(page.getByRole('alert')).toHaveText('Pick one or more, or Prefer not to say.');
  await expect(question(page, asked)).toBeVisible();
  // Ticked by press or number, and a second press unticks.
  await groups.getByRole('button', { name: 'White' }).click();
  await page.keyboard.press('2');
  await page.keyboard.press('1');
  await page.keyboard.press('1');
  await expect(groups.getByRole('button', { pressed: true })).toHaveText([
    '2Black or African',
    '7White',
  ]);
  await save.click();

  await expect(question(page, 'Do you have a disability?')).toBeFocused();
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('listitem').filter({ hasText: 'Ethnicity' })).toHaveText(
    'Ethnicity · Black or African, White',
  );
  expect(await stored(page)).toEqual(
    expect.arrayContaining([
      {
        standing: { topic: 'ethnicity', choice: 'groups', groups: ['black', 'white'] },
        words: 'Black or African, White',
      },
    ]),
  );

  // Brought back to change, it starts as they left it; "Prefer not to say" saves at its press.
  await saved.getByRole('button', { name: 'Change Ethnicity' }).click();
  await expect(question(page, asked)).toBeFocused();
  await expect(page.getByText('You said: Black or African, White.')).toBeVisible();
  await expect(groups.getByRole('button', { pressed: true })).toHaveText([
    '2Black or African',
    '7White',
  ]);
  await page.keyboard.press('8');
  await expect(saved.getByRole('listitem').filter({ hasText: 'Ethnicity' })).toHaveText(
    'Ethnicity · Prefer not to say',
  );
  // Brought back again, "Prefer not to say" is the one ticked.
  await saved.getByRole('button', { name: 'Change Ethnicity' }).click();
  await expect(question(page, asked)).toBeFocused();
  await expect(groups.getByRole('button', { pressed: true })).toHaveText(['8Prefer not to say']);
});

test('its segment fills as the last question is done, and coming back shows where they are', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  const segment = page.getByRole('banner').locator('[data-state]').nth(3);
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  await page.keyboard.press('2');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(segment).toHaveAttribute('data-state', 'current');
  await page.keyboard.press('1');
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  await page.keyboard.press('1');
  await expect(question(page, 'How do you describe your gender?')).toBeFocused();
  await page.getByRole('button', { name: 'Prefer not to say to all of these' }).click();
  await expect(question(page, MORE)).toBeFocused();
  await page.keyboard.press('2');
  await expect(question(page, 'That’s all of them.')).toBeFocused();
  // Every question done is the step finished, before "Continue": its segment fills, as a step's does.
  await expect(segment).toHaveAttribute('data-state', 'done');
  await expect(segment).toHaveAttribute('data-filling', '');
  expect(await storedSetting(page, 'onboardingDone')).toContain('answers');
  await page.reload();
  await expect(question(page, 'That’s all of them.')).toBeVisible();
  // Finished on an earlier visit, the step on screen is marked as where the person is.
  await expect(segment).toHaveAttribute('data-state', 'current');
  await expect(segment).not.toHaveAttribute('data-filling');
});

test('"skip the rest" pressed while an answer saves leaves the card being answered alone', async ({
  page,
  extensionId,
}) => {
  // The card being answered isn't left for a form too, from the list before the save. A number
  // key and the press, in one task, so the save can't land between them.
  await atAnswers(page, extensionId);
  await page.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }));
    [...document.querySelectorAll('button')]
      .find((each) => each.textContent === 'Skip the rest')
      ?.click();
  });
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(page).toHaveURL(/#\/answers$/);
  expect(await storedSetting(page, 'answersAskLater')).toEqual(['elsewhere']);
});

test('picks a date to start from: today or later, said in words in the list', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await page.keyboard.press('4');
  const date = page.getByLabel('Date', { exact: true });
  await expect(date).toBeFocused();
  // Nothing is saved until the date is.
  expect(await stored(page)).toHaveLength(1);

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Pick the date you could start.')).toBeVisible();
  await date.fill('2020-01-01');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Pick today or a later date.')).toBeVisible();
  // A year of five digits, which the date control takes, is asked about, not saved.
  await date.evaluate((input: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
      input,
      '20311-03-03',
    );
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Check the year: it should have four digits.')).toBeVisible();
  await date.fill('2031-03-03');
  await date.press('Enter');

  await expect(question(page, 'What salary are you after?')).toBeFocused();
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('listitem')).toHaveText([
    'Moving for a job · Open to it',
    'Start date · From March 3, 2031',
  ]);
  expect(await stored(page)).toEqual(
    expect.arrayContaining([
      {
        standing: { topic: 'start', choice: 'date', date: '2031-03-03' },
        words: 'From March 3, 2031',
      },
    ]),
  );
});

test('sets a salary range: its currency, the lowest and the highest, per year', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await page.keyboard.press('1');
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  await expect(page.getByText('Only filled in when a form asks for it.')).toBeVisible();
  await page.keyboard.press('2');
  const currency = page.getByRole('combobox', { name: 'Currency' });
  await expect(currency).toBeFocused();

  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Choose the currency.')).toBeVisible();
  await expect(page.getByText('Write the lowest, in numbers.')).toBeVisible();
  await currency.fill('Nigerian');
  await page.getByRole('option', { name: 'Nigerian Naira (NGN)' }).click();
  await page.getByLabel('From', { exact: true }).fill('8,000,000');
  await page.getByLabel('To', { exact: true }).fill('6,000,000');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Make it at least the lowest.')).toBeVisible();
  await page.getByLabel('To', { exact: true }).fill('10,000,000');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(question(page, 'How do you describe your gender?')).toBeFocused();
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('listitem').nth(2)).toHaveText(
    'Salary · ₦8,000,000 to ₦10,000,000 a year',
  );
  expect(await stored(page)).toEqual(
    expect.arrayContaining([
      {
        standing: {
          topic: 'salary',
          choice: 'range',
          range: { currency: 'NGN', min: 8_000_000, max: 10_000_000, per: 'year' },
        },
        words: '₦8,000,000 to ₦10,000,000 a year',
      },
    ]),
  );
});

test('takes an hourly rate with pence, and refuses an amount it can’t read for sure', async ({
  page,
  extensionId,
}) => {
  // "25.50" is never read as 2,550.
  await atAnswers(page, extensionId);
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await page.keyboard.press('1');
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  await page.keyboard.press('2');
  const currency = page.getByRole('combobox', { name: 'Currency' });
  await currency.fill('British');
  await page.getByRole('option', { name: 'British Pound (GBP)' }).click();
  await page.getByLabel('From', { exact: true }).fill('25,50');
  await page.getByLabel('To', { exact: true }).fill('30');
  await page.getByText('Hour', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Hour' })).toBeChecked();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Write the lowest, in numbers.')).toBeVisible();
  await page.getByLabel('From', { exact: true }).fill('25.50');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(question(page, 'How do you describe your gender?')).toBeFocused();
  await expect(
    page
      .getByRole('region', { name: /^Saved/ })
      .getByRole('listitem')
      .nth(2),
  ).toHaveText('Salary · £25.50 to £30 an hour');
});

/** Sam Okoro's resume read, whose contact line ends "Lagos, Nigeria", then the step. */
async function atAnswersWithResume(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page, 'sam-okoro.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/answers`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

/** A country's row on "where can you already work?": its two answers, named for the country. */
const row = (page: Page, country: string) => page.getByRole('radiogroup', { name: country });

test('asks where they can already work, from the country on their resume, then about everywhere else', async ({
  page,
  extensionId,
}) => {
  await atAnswersWithResume(page, extensionId);
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(question(page, 'Where can you already work?')).toBeVisible();
  await expect(saved.getByRole('heading')).toHaveText('Saved · 0 of 13');
  // The resume's country, suggested: whether they need sponsorship there is theirs to say.
  await expect(row(page, 'Nigeria').getByRole('radio')).toHaveCount(2);
  await expect(row(page, 'Nigeria').getByRole('radio', { checked: true })).toHaveCount(0);

  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('combobox', { name: 'Add a country' }).fill('United K');
  await page.getByRole('option', { name: 'United Kingdom', exact: true }).click();
  await row(page, 'United Kingdom').getByText('I’ll need sponsorship later').click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(question(page, 'And everywhere else?')).toBeFocused();
  await expect(page.getByText('Every country but Nigeria and the United Kingdom.')).toBeVisible();
  await expect(saved.getByRole('heading')).toHaveText('Saved · 2 of 14');
  await expect(saved.getByRole('listitem')).toHaveText([
    'Nigeria · No sponsorship needed',
    'United Kingdom · I’ll need sponsorship later',
  ]);
  await expect(page.getByRole('status').filter({ hasText: 'Saved:' })).toHaveText(
    'Saved: Work in Nigeria, No sponsorship needed. Work in the United Kingdom, I’ll need sponsorship later.',
  );
  // "Ask me each time" is its own way to leave it for a form.
  await expect(page.getByRole('button', { name: 'Ask me when it comes up' })).toHaveCount(0);
  await page.keyboard.press('1');

  await expect(question(page, 'Would you move for a job?')).toBeFocused();
  await expect(saved.getByRole('listitem').nth(2)).toHaveText(
    'Everywhere else · I’d need sponsorship',
  );
  expect(await storedSetting(page, 'workIn')).toEqual(['NG', 'GB']);
  const answers = await stored(page);
  expect(answers).toHaveLength(3);
  expect(answers).toEqual(
    expect.arrayContaining([
      {
        standing: { topic: 'work', country: 'NG', choice: 'yes' },
        words: 'No sponsorship needed',
      },
      {
        standing: { topic: 'work', country: 'GB', choice: 'later' },
        words: 'I’ll need sponsorship later',
      },
      { standing: { topic: 'elsewhere', choice: 'sponsor' }, words: 'I’d need sponsorship' },
    ]),
  );

  // Coming back, both are done and listed.
  await page.reload();
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  await expect(saved.getByRole('listitem')).toHaveCount(3);
});

test('while a card asks, its own Save leads and “Continue” is a quiet way out; at the end, it leads', async ({
  page,
  extensionId,
}) => {
  await atAnswersWithResume(page, extensionId);
  /** A button's fill: the primary's cobalt, or the panel's white for a quieter one. */
  const fill = (name: string) =>
    page
      .getByRole('button', { name, exact: true })
      .evaluate((button) => getComputedStyle(button).backgroundColor);
  const LEADS = 'rgb(43, 59, 255)';
  const QUIET = 'rgb(255, 255, 255)';

  await expect(question(page, 'Where can you already work?')).toBeVisible();
  expect(await fill('Save')).toBe(LEADS);
  // With nothing saved yet, "Skip the rest" is the one way out.
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toHaveCount(0);
  // Save is the card's, at its foot beside "Ask me when it comes up", not the box's own button.
  // Measured once the card has risen in: the two are read one after the other.
  await settled(page);
  const save = await page.getByRole('button', { name: 'Save' }).boundingBox();
  const later = await page.getByRole('button', { name: 'Ask me when it comes up' }).boundingBox();
  if (save === null || later === null) throw new Error('The card’s foot isn’t drawn.');
  expect(Math.abs(save.y + save.height / 2 - (later.y + later.height / 2))).toBeLessThan(1);

  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('button', { name: 'Save' }).click();
  for (const [asked, key] of [
    ['And everywhere else?', '1'],
    ['Would you move for a job?', '1'],
    ['When could you start?', '3'],
    ['What salary are you after?', '1'],
    ['How do you describe your gender?', '4'],
    ['Which of these describe you?', '8'],
    ['Do you have a disability?', '2'],
    ['Are you a veteran?', '2'],
    [MORE, '2'],
  ] as const) {
    await expect(question(page, asked)).toBeFocused();
    // A card answered with a press has no Save, and "Continue" stays quiet on it too.
    expect(await fill('Continue')).toBe(QUIET);
    await page.keyboard.press(key);
  }
  await expect(question(page, 'That’s all of them.')).toBeFocused();
  expect(await fill('Continue')).toBe(LEADS);
});

test('what’s still to answer is listed under what’s saved, the card asking now first, until none is left', async ({
  page,
  extensionId,
}) => {
  await atAnswersWithResume(page, extensionId);
  const still = page.getByRole('list', { name: 'Still to answer' });
  const current = still.locator('[aria-current="step"]');
  await expect(still.getByRole('listitem')).toHaveText([
    'Right to work',
    'Everywhere else',
    'Moving for a job',
    'Start date',
    'Salary',
    'Gender',
    'Ethnicity',
    'Disability',
    'Veteran status',
    'More about you · 4',
  ]);
  await expect(current).toHaveText('Right to work');

  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(question(page, 'And everywhere else?')).toBeFocused();
  await expect(still.getByRole('listitem')).toHaveCount(9);
  await expect(current).toHaveText('Everywhere else');
  for (const [asked, key] of [
    ['And everywhere else?', '1'],
    ['Would you move for a job?', '1'],
  ] as const) {
    await expect(question(page, asked)).toBeFocused();
    await page.keyboard.press(key);
  }
  // Each answer lands where its question was: a saved row of one line, its pencil in it, is as
  // tall as a row still to come, so the list below doesn't move as answers land.
  await expect(question(page, 'When could you start?')).toBeFocused();
  const savedRow = await page
    .getByRole('region', { name: /^Saved/ })
    .getByRole('listitem')
    .filter({ hasText: 'Moving for a job · Open to it' })
    .boundingBox();
  const coming = still.getByRole('listitem').first();
  const comingRow = await coming.boundingBox();
  expect(comingRow?.height).toBe(savedRow?.height);
  // And they're one card: the row still to come starts where the last saved one ends, its own rule
  // on top as between any two rows, as wide and at the same edge.
  expect(comingRow?.y).toBe((savedRow?.y ?? 0) + (savedRow?.height ?? 0));
  expect(await coming.evaluate((row) => getComputedStyle(row).borderTopWidth)).toBe('1px');
  expect(comingRow?.x).toBe(savedRow?.x);
  expect(comingRow?.width).toBe(savedRow?.width);

  for (const [asked, key] of [
    ['When could you start?', '3'],
    ['What salary are you after?', '1'],
    ['How do you describe your gender?', '4'],
    ['Which of these describe you?', '8'],
    ['Do you have a disability?', '2'],
    ['Are you a veteran?', '2'],
    [MORE, '2'],
  ] as const) {
    await expect(question(page, asked)).toBeFocused();
    await page.keyboard.press(key);
  }
  await expect(question(page, 'That’s all of them.')).toBeFocused();
  await expect(still).toHaveCount(0);
});

test('with every question done, the card says so in its own size, and “Continue” is in it', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  // The first card's keys answer it as it shows; each after takes focus as it comes.
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  await page.keyboard.press('1');
  for (const [asked, key] of [
    ['When could you start?', '3'],
    ['What salary are you after?', '1'],
    ['How do you describe your gender?', '4'],
    ['Which of these describe you?', '8'],
    ['Do you have a disability?', '2'],
    ['Are you a veteran?', '2'],
    [MORE, '2'],
  ] as const) {
    await expect(question(page, asked)).toBeFocused();
    await page.keyboard.press(key);
  }
  await expect(question(page, 'That’s all of them.')).toBeFocused();
  const card = page.getByRole('region', { name: 'That’s all of them.' });
  const go = card.getByRole('button', { name: 'Continue' });
  await expect(go).toBeVisible();
  // The one way on; "Skip the rest" has nothing left to skip.
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Skip the rest' })).toHaveCount(0);
  // Once the last answer has landed, the card comes to the height of what it says, its button last.
  const box = async (target: Locator) => {
    const found = await target.boundingBox();
    if (found === null) throw new Error('Not drawn.');
    return found;
  };
  await expect
    .poll(async () => {
      const [whole, button] = [await box(card), await box(go)];
      return whole.y + whole.height - (button.y + button.height);
    })
    .toBeLessThan(60);
  await go.click();
  await expect(page).toHaveURL(/#\/pin$/);
});

test('finishing the step stamps its card and counts what was saved, kept private and left; later, the counts stand alone', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atAnswers(page, extensionId);
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await page.keyboard.press('3');
  // Salary is left for a form, as everywhere else was.
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  await page.getByRole('button', { name: 'Ask me when it comes up' }).click();
  for (const [asked, key] of [
    ['How do you describe your gender?', '4'],
    ['Which of these describe you?', '8'],
    ['Do you have a disability?', '2'],
    ['Are you a veteran?', '2'],
    [MORE, '2'],
  ] as const) {
    await expect(question(page, asked)).toBeFocused();
    await page.keyboard.press(key);
  }
  const card = page.getByRole('region', { name: 'That’s all of them.' });
  // Ten saved, six of them "prefer not to say" (gender, ethnicity and the four), and two left.
  const counts = [/10 answers saved$/, /6 kept private$/, /2 left for a form to ask$/];
  await expect(card.getByRole('listitem')).toHaveText(counts);
  // The stamp lands beside the card's heading, as practice done's does on its picture.
  const stamps = () =>
    page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((each) => each instanceof CSSAnimation && each.animationName.includes('_stamp_'))
          .length,
    );
  expect(await stamps()).toBe(1);
  // The numbers come right under the title, not under the stamp, which stands clear of them.
  const heading = await card.getByRole('heading').boundingBox();
  const last = card.getByRole('listitem').last();
  const number = await last.locator('span').first().boundingBox();
  const stamp = await card.locator('svg').first().boundingBox();
  if (heading === null || number === null || stamp === null) throw new Error('Not drawn.');
  expect(number.y - (heading.y + heading.height)).toBeLessThan(24);
  expect(number.x + 60).toBeLessThan(stamp.x - 8);
  // Changing an answer then keeping it brings the card back as it stands: the end played once.
  const saved = page.getByRole('region', { name: /^Saved/ });
  await saved.getByRole('button', { name: 'Change Start date' }).click();
  await expect(question(page, 'When could you start?')).toBeFocused();
  await page.getByRole('button', { name: 'Keep my answer' }).click();
  await expect(card.getByRole('listitem')).toHaveText(counts);
  expect(await stamps()).toBe(0);

  // Come back to later, the step is an edit page: its counts as they were, and no stamp.
  await page.reload();
  await expect(card.getByRole('listitem')).toHaveText(counts);
  expect(await stamps()).toBe(0);
  // On a phone the three stay in one row, their words wrapping under them, so the way on is near.
  await page.setViewportSize({ width: 390, height: 844 });
  const tops = await card
    .getByRole('listitem')
    .evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});

test('a saved answer can be changed: its card comes back saying what was said, and the new one replaces it', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(saved.getByRole('listitem')).toHaveText(['Moving for a job · Open to it']);

  // A slip: a press saves at once, and it was meant to be "No".
  await saved.getByRole('button', { name: 'Change Moving for a job' }).click();
  await expect(question(page, 'Would you move for a job?')).toBeFocused();
  await expect(page.getByText('You said: Open to it.', { exact: true })).toBeVisible();
  // Chosen, and quiet: the moment it was saved in doesn't play again.
  const pill = (asked: string, words: string) =>
    page.getByRole('group', { name: asked }).getByRole('button', { name: words });
  await expect(pill('Would you move for a job?', 'Open to it')).toHaveAttribute('data-picked');
  await expect(pill('Would you move for a job?', 'Open to it')).not.toHaveAttribute('data-landing');
  await expect(page.getByRole('button', { name: 'Ask me when it comes up' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Keep my answer' })).toBeVisible();
  // While it's changed, no question still to answer is the one asking.
  await expect(
    page.getByRole('list', { name: 'Still to answer' }).locator('[aria-current]'),
  ).toHaveCount(0);
  await page.keyboard.press('2');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(saved.getByRole('listitem')).toHaveText(['Moving for a job · No']);
  expect(await stored(page)).toEqual([
    { standing: { topic: 'moving', choice: 'no' }, words: 'No' },
  ]);

  // "Keep my answer" leaves it as it is, and the step carries on where it was.
  await saved.getByRole('button', { name: 'Change Moving for a job' }).click();
  await expect(question(page, 'Would you move for a job?')).toBeFocused();
  await page.getByRole('button', { name: 'Keep my answer' }).click();
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(saved.getByRole('listitem')).toHaveText(['Moving for a job · No']);

  // A card with fields of its own, brought back, shows the choice pressed now, not the one saved.
  await page.keyboard.press('3');
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  await saved.getByRole('button', { name: 'Change Start date' }).click();
  await expect(question(page, 'When could you start?')).toBeFocused();
  await pill('When could you start?', 'Pick a date').click();
  await expect(pill('When could you start?', 'Pick a date')).toHaveAttribute('data-picked');
  await expect(pill('When could you start?', 'In a month')).not.toHaveAttribute('data-picked');
});

test('where they can work can be changed too: the countries card comes back with its rows as saved', async ({
  page,
  extensionId,
}) => {
  await atAnswersWithResume(page, extensionId);
  const saved = page.getByRole('region', { name: /^Saved/ });
  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(question(page, 'And everywhere else?')).toBeFocused();

  await saved.getByRole('button', { name: 'Change Work in Nigeria' }).click();
  await expect(question(page, 'Where can you already work?')).toBeFocused();
  await expect(
    row(page, 'Nigeria').getByRole('radio', { name: 'No sponsorship needed' }),
  ).toBeChecked();
  await expect(page.getByRole('button', { name: 'Keep my answer' })).toBeVisible();
  // Saved, it isn't still to answer while it's changed.
  await expect(page.getByRole('list', { name: 'Still to answer' })).not.toContainText(
    'Right to work',
  );
  await row(page, 'Nigeria').getByText('I’ll need sponsorship later').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(question(page, 'And everywhere else?')).toBeFocused();
  await expect(saved.getByRole('listitem')).toHaveText(['Nigeria · I’ll need sponsorship later']);

  // Skipping the rest during a change leaves what's open for a form, never what's saved.
  await saved.getByRole('button', { name: 'Change Work in Nigeria' }).click();
  await expect(question(page, 'Where can you already work?')).toBeFocused();
  await page.getByRole('button', { name: 'Skip the rest' }).click();
  await expect(page).toHaveURL(/#\/pin$/);
  expect(await storedSetting(page, 'answersAskLater')).not.toContain('work');
});

test('a saved answer’s words never break across lines: a long row breaks before them', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await atAnswersWithResume(page, extensionId);
  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('combobox', { name: 'Add a country' }).fill('United K');
  await page.getByRole('option', { name: 'United Kingdom', exact: true }).click();
  await row(page, 'United Kingdom').getByText('I’ll need sponsorship later').click();
  await page.getByRole('button', { name: 'Save' }).click();
  const rows = page.getByRole('region', { name: /^Saved/ }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  /** How many lines some text takes, by where its pieces sit. */
  const linesOf = (text: Locator) =>
    text.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    });
  // The longer row runs to two lines, and its answer is whole on one of them.
  const long = rows.nth(1);
  await expect(long).toHaveText('United Kingdom · I’ll need sponsorship later');
  // The row's words: the first span, which holds the answer's own.
  expect(await linesOf(long.locator('span').first())).toBe(2);
  for (const each of await rows.all()) expect(await linesOf(each.locator('strong'))).toBe(1);
});

test('with no room beside the rows, the card comes first, its question in view, the rows as wide under it; beside them, it’s on their right', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await atAnswersWithResume(page, extensionId);
  const rows = page.getByRole('list', { name: 'Still to answer' });
  const card = page.getByRole('region', { name: 'Where can you already work?' });
  const save = card.getByRole('button', { name: 'Save' });
  const bottomOf = async (box: Promise<{ y: number; height: number } | null>) => {
    const { y, height } = (await box) ?? { y: Infinity, height: 0 };
    return y + height;
  };
  let [list, question] = [await rows.boundingBox(), await card.boundingBox()];
  // Where the answers go is said right under the card, over the rows.
  const note = page.getByText('Your answers stay on this device', { exact: false });
  const [noteTop, noteBottom] = [(await note.boundingBox())?.y, await bottomOf(note.boundingBox())];
  expect(noteTop).toBeGreaterThan((question?.y ?? 0) + (question?.height ?? 0));
  expect(noteBottom).toBeLessThan(list?.y ?? 0);
  // Too narrow for both side by side: the card on top, all of it in the window here, and the rows
  // under it, filling the width it does. On a phone, under the step's title, its question.
  expect(list?.y).toBeGreaterThan((question?.y ?? 0) + (question?.height ?? 0));
  expect(list?.width).toBe(question?.width);
  expect(await bottomOf(save.boundingBox())).toBeLessThanOrEqual(900);
  await page.setViewportSize({ width: 390, height: 844 });
  const asked = card.getByRole('heading', { name: 'Where can you already work?' });
  expect(await bottomOf(asked.boundingBox())).toBeLessThanOrEqual(844);
  // Wide enough: the card beside them, on their right, and the rows at the column's own width.
  await page.setViewportSize({ width: 1440, height: 900 });
  [list, question] = [await rows.boundingBox(), await card.boundingBox()];
  expect(question?.x).toBeGreaterThan((list?.x ?? 0) + (list?.width ?? 0));
  expect(list?.width).toBe(380);
  // The note is still the card's, beside the rows, in view.
  const beside = await note.boundingBox();
  expect(beside?.x).toBe(question?.x);
  expect(await bottomOf(note.boundingBox())).toBeLessThan(900);
});

test('suggests the country the state on the resume is in, with nothing chosen', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  // Alex Rivera's resume says "Portland, OR", and gives a +1 phone.
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/answers`);
  await expect(question(page, 'Where can you already work?')).toBeVisible();
  await expect(row(page, 'United States').getByRole('radio')).toHaveCount(2);
  await expect(row(page, 'United States').getByRole('radio', { checked: true })).toHaveCount(0);
});

test('with no country listed, everywhere else is every country', async ({ page, extensionId }) => {
  await atAnswersWithResume(page, extensionId);
  await page.getByRole('button', { name: 'Remove Nigeria' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(question(page, 'And everywhere else?')).toBeFocused();
  await expect(page.getByText('That’s every country, since you didn’t list one.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Saved/ })).toHaveText('Saved · 0 of 12');
  expect(await storedSetting(page, 'workIn')).toEqual([]);
});

test('where they can work can wait for a form, and everywhere else with it', async ({
  page,
  extensionId,
}) => {
  await atAnswersWithResume(page, extensionId);
  await expect(question(page, 'Where can you already work?')).toBeVisible();
  await page.getByRole('button', { name: 'Ask me when it comes up' }).click();

  await expect(question(page, 'Would you move for a job?')).toBeFocused();
  expect(await storedSetting(page, 'answersAskLater')).toEqual(['work', 'elsewhere']);
  // Never set: where they can work wasn't said.
  expect(await storedSetting(page, 'workIn')).toBeUndefined();
  await page.reload();
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
});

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

test('an answer lands with the small moment, then the next card is the only one', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atAnswers(page, extensionId);
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  // The pill pressed is marked, to find it again in the picture the card leaves.
  await page.getByRole('button', { name: 'Open to it' }).evaluate((pill) => {
    pill.setAttribute('data-pressed-here', '');
  });
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();

  // The picture is the card as it was, the same element, so its pill's fill and check play on
  // from the press rather than starting over once the answer is saved.
  await expect(page.locator('[inert] [data-pressed-here][data-landing]')).toHaveCount(1);
  // SPEC 4.1: the pill fills from the left and its check pops, the answer's row turns in place
  // with its own check and its words coming in (never dropping in late), the count turns over,
  // and the card answered fades as the next comes in.
  expect(await playing(page, 'pick-fill')).toBe(1);
  expect(await playing(page, '_pop_')).toBe(2);
  expect(await playing(page, '_drop_')).toBe(0);
  expect(await playing(page, '_out_')).toBe(2);
  expect(await playing(page, '_in_')).toBe(3);
  // The card answered is a picture, out of reach: its keys and buttons are gone.
  await expect(page.locator('[inert]')).toHaveCount(1);
  await page.keyboard.press('2');
  await expect(question(page, 'What salary are you after?')).toBeFocused();

  await expect(page.getByRole('heading', { name: /^Saved/ })).toHaveText('Saved · 2 of 12');
  await expect(page.locator('[inert]')).toHaveCount(0);
  expect((await stored(page)).map(({ words }) => words)).toEqual(
    expect.arrayContaining(['Open to it', 'In two weeks']),
  );
});

test('a saved answer turns its row where its question was, and the next turns as its card comes in', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atAnswers(page, extensionId);
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  const still = page.getByRole('list', { name: 'Still to answer' });
  await expect(still.getByRole('listitem').first()).toHaveText('Moving for a job');
  const where = await still.getByRole('listitem').first().boundingBox();
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  /** The page with every animation held `ms` into the moment. */
  const at = (ms: number) =>
    page.evaluate((time) => {
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = time;
      }
    }, ms);
  const answered = page
    .getByRole('region', { name: /^Saved/ })
    .getByRole('listitem')
    .filter({ hasText: 'Moving for a job' });
  const next = still.getByRole('listitem').first();
  /** How far the highlighter has swept in behind the next question's words. */
  const nextSweep = () =>
    next
      .locator('[data-sweep]')
      .evaluate((word) => new DOMMatrix(getComputedStyle(word, '::before').transform).a);
  // From the start: the answer's row, where the question's was, there to be seen, and the next
  // question not yet the one asked, while its card is still the one answered.
  await at(0);
  const landed = await answered.boundingBox();
  expect(Math.abs((landed?.y ?? 0) - (where?.y ?? 0))).toBeLessThanOrEqual(1);
  expect(await answered.evaluate((row) => Number(getComputedStyle(row).opacity))).toBe(1);
  await at(300);
  expect(await nextSweep()).toBe(0);
  // As the next card comes in, its question's words go onto the highlighter.
  await at(2000);
  expect(await nextSweep()).toBe(1);
  await expect(next).toHaveText('Start date');
});

test('the countries land as an answer does: each row turns in place, the count turns, the card fades', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atAnswersWithResume(page, extensionId);
  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('combobox', { name: 'Add a country' }).fill('Canada');
  await page.getByRole('option', { name: 'Canada', exact: true }).click();
  await row(page, 'Canada').getByText('I’ll need sponsorship later').click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(question(page, 'And everywhere else?')).toBeFocused();
  const saved = page.getByRole('region', { name: /^Saved/ });
  // Each row is there at once, where the question was, its check popping a stagger after the
  // one before, and nothing drops in.
  await expect(saved.getByRole('listitem').nth(0).locator('svg').first()).toHaveAttribute(
    'data-at',
    '1',
  );
  await expect(saved.getByRole('listitem').nth(1).locator('svg').first()).toHaveAttribute(
    'data-at',
    '2',
  );
  expect(
    await saved.evaluate(
      (list) =>
        list
          .getAnimations({ subtree: true })
          .filter(
            (animation) =>
              animation instanceof CSSAnimation && animation.animationName.includes('_drop_'),
          ).length,
    ),
  ).toBe(0);
  // The card saved is a picture of its rows as answered, out of reach, fading as the next comes
  // in. Hidden from screen readers on purpose, so asked for with what's hidden.
  await expect(page.locator('[inert]')).toContainText('Where can you already work?');
  await expect(
    page.locator('[inert]').getByRole('radiogroup', { name: 'Canada', includeHidden: true }),
  ).toHaveCount(1);
  await expect(page.locator('[inert]')).toHaveCount(0);
  await expect(saved.getByRole('heading')).toHaveText('Saved · 2 of 14');
});

/**
 * Watches the page's animations, a frame at a time, and records each one that moves a height,
 * through its heights and then its duration, as `window.heights`.
 */
const recordHeights = (page: Page) =>
  page.evaluate(() => {
    const heights: string[][] = [];
    Object.assign(window, { heights });
    const seen = new WeakSet<Animation>();
    const look = () => {
      for (const animation of document.getAnimations()) {
        if (seen.has(animation)) continue;
        seen.add(animation);
        const frames = (animation.effect as KeyframeEffect | null)?.getKeyframes() ?? [];
        if (frames.some((frame) => 'height' in frame)) {
          const duration = String(animation.effect?.getTiming().duration);
          heights.push([...frames.map((frame) => String(frame['height'])), duration]);
        }
      }
      requestAnimationFrame(look);
    };
    look();
  });
const heights = (page: Page) =>
  page.evaluate(() => (window as unknown as { heights: string[][] }).heights);

/** From "when could you start?", four answers in two rows, to the salary card's two in one. */
async function startToSalary(page: Page) {
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await recordHeights(page);
  await page.keyboard.press('1');
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  await expect(page.locator('[inert]')).toHaveCount(0);
}

test('once an answered card goes, the card eases to the next one’s height', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atAnswers(page, extensionId);
  await startToSalary(page);
  // From the height the two shared to the next one's, rather than jumping, over --moment-in (the
  // build writes it ".32s"), and it ends there.
  await expect.poll(() => heights(page)).toHaveLength(1);
  const [[from = '', to = '', duration = ''] = []] = await heights(page);
  expect(parseFloat(from)).toBeGreaterThan(parseFloat(to));
  expect(Number(duration)).toBe(320);
  const card = page.locator('section[aria-labelledby="the-question"]');
  await expect
    .poll(() => card.evaluate((section) => section.getBoundingClientRect().height))
    .toBe(parseFloat(to));
});

test('with reduced motion, the card takes the next one’s height at once', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await atAnswers(page, extensionId);
  await startToSalary(page);
  expect(await heights(page)).toEqual([]);
});

test('with reduced motion an answer lands at once, with the same words', async ({
  page,
  extensionId,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await atAnswers(page, extensionId);
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  await page.keyboard.press('1');

  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(page.getByRole('region', { name: /^Saved/ }).getByRole('listitem')).toHaveText([
    'Moving for a job · Open to it',
  ]);
  expect(await playing(page, 'pick|_pop_|_drop_|_out_|_in_')).toBe(0);
  await expect(page.getByRole('heading', { name: /^Saved/ })).toHaveText('Saved · 1 of 12');
});
