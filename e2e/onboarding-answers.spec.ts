import type { Locator, Page } from '@playwright/test';
import { expect, test, withMotion } from './fixtures';
import { holdMoment, playing } from './motion';
import {
  giveResume,
  MORE_ABOUT_YOU as MORE,
  putSetting,
  settled,
  storedSetting,
} from './onboarding-steps';
import { readStore } from './storage';

/*
 * Onboarding's "answer once" (SPEC 4.1, step 5): the questions fillfree never guesses, one at a
 * time, each answer saved on the answer bank's first shelf and written on the sheet on the desk.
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

/** The sheet of what they've said, a line to each question, over their own paper. */
const sheet = (page: Page) => page.getByRole('region', { name: /^Saved answers/ });
/** How many of its lines are answered, of how many: "4 of 13". */
const count = (page: Page) => sheet(page).getByRole('heading');
/** Its lines with an answer on them, top to bottom: "Moving for a job Open to it". */
const answers = (page: Page) =>
  sheet(page)
    .getByRole('listitem')
    .filter({ has: page.locator('strong') });
/** The line the step asks now. */
const asking = (page: Page) => sheet(page).locator('[aria-current="step"]');
/** Where they can work, as `atAnswers` leaves it. */
const NOWHERE = 'Right to work No country yet';

/** The step with nothing left to ask: its title says so and has the keyboard. */
async function isDone(page: Page, title = 'your answers are saved.') {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(1);
}

test('answers each question by press or number, one at a time, and writes what it saved on the sheet', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('answer once, never again.');
  // Up front, what the step costs.
  await expect(
    page.getByText('fillfree never guesses these. Most take one press.', { exact: true }),
  ).toBeVisible();
  await expect(count(page)).toHaveText('Saved answers 1 of 13');
  await expect(asking(page)).toHaveText(['Moving for a job Not answered yet']);
  await expect(page.getByText('Press 1 or 2', { exact: true })).toBeVisible();

  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(answers(page)).toHaveText([NOWHERE, 'Moving for a job Open to it']);
  await expect(asking(page)).toHaveText(['Start date Not answered yet']);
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

  // Every question answered, the title says so, and the lead stops telling how to answer.
  await isDone(page);
  await expect(
    page.getByText(
      'fillfree never guesses these. You can change any of them here, or in Settings later.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText(/Most take one press/u)).toHaveCount(0);
  await expect(page.getByText(/each is used only where a form asks for it\./)).toHaveCount(1);
  await expect(count(page)).toHaveText('Saved answers 12 of 13');
  await expect(answers(page)).toHaveText([
    NOWHERE,
    'Moving for a job Open to it',
    'Start date In a month',
    'Salary Decide per job',
    'Gender Prefer not to say',
    'Ethnicity Prefer not to say',
    'Disability No',
    'Veteran status No',
    'Sexual orientation Straight',
    'Transgender No',
    'Religion No religion',
    'Pronouns Prefer not to say',
  ]);
  await expect(asking(page)).toHaveCount(0);
  expect(await stored(page)).toEqual(
    expect.arrayContaining([
      { standing: { topic: 'moving', choice: 'yes' }, words: 'Open to it' },
      { standing: { topic: 'start', choice: 'month', date: null }, words: 'In a month' },
      { standing: { topic: 'gender', choice: 'not-say' }, words: 'Prefer not to say' },
    ]),
  );

  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/#\/pin$/);
  expect(await storedSetting(page, 'onboardingDone')).toContain('answers');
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
  await expect(answers(page).nth(1)).toHaveText('Moving for a job No');
});

test('coming back shows what was saved and the next question, and the step isn’t done till it’s finished', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.keyboard.press('2');
  await expect(question(page, 'When could you start?')).toBeFocused();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(answers(page)).toHaveText([NOWHERE, 'Moving for a job No']);
  await expect(question(page, 'When could you start?')).toBeVisible();
  // One way out while there's more to ask, and it says what it does.
  await expect(page.getByRole('button', { name: 'Skip the rest' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toHaveCount(0);
  expect((await storedSetting(page, 'onboardingDone')) ?? []).not.toContain('answers');
});

test('a question asked later goes, saves nothing and doesn’t come back, and its line brings it back to answer', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  await page.getByRole('button', { name: 'Ask me when it comes up' }).click();
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'fillfree will ask' })).toHaveText(
    'Moving for a job: fillfree will ask when a form does.',
  );
  const moving = sheet(page).getByRole('listitem').filter({ hasText: 'Moving for a job' });
  await expect(moving).toHaveText('Moving for a job Ask me');
  await expect(answers(page)).toHaveText([NOWHERE]);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(question(page, 'When could you start?')).toBeVisible();
  expect(await storedSetting(page, 'answersAskLater')).toEqual(['elsewhere', 'moving']);
  expect(await stored(page)).toEqual([]);

  // They can answer it after all, from its line.
  await moving.getByRole('button', { name: 'Answer Moving for a job' }).click();
  await expect(question(page, 'Would you move for a job?')).toBeFocused();
  await page.keyboard.press('1');
  await expect(moving).toHaveText('Moving for a job Open to it');
  await expect(question(page, 'When could you start?')).toBeFocused();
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
  await expect(count(page)).toHaveText('Saved answers 8 of 13');
  await expect(answers(page)).toHaveText([
    NOWHERE,
    'Moving for a job No',
    'Start date Right away',
    'Salary Decide per job',
    'Gender Prefer not to say',
    'Ethnicity Prefer not to say',
    'Disability Prefer not to say',
    'Veteran status Prefer not to say',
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
  for (const asked of ['How do you describe your gender?', 'Which of these describe you?']) {
    await expect(question(page, asked)).toBeFocused();
    // The card answered goes as the next lands: measured once it's the only one.
    await expect(page.getByText(WHY, { exact: true })).toHaveCount(1);
    const [above, why, below] = await Promise.all([
      page.getByRole('group', { name: asked }).boundingBox(),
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
  NOWHERE,
  'Moving for a job Open to it',
  'Start date Right away',
  'Salary Decide per job',
  'Gender Prefer not to say',
  'Ethnicity Prefer not to say',
  'Disability Prefer not to say',
  'Veteran status Prefer not to say',
];

test('asks the self-ID questions fewer forms ask as one card, then, answered now, a card each', async ({
  page,
  extensionId,
}) => {
  await atMore(page, extensionId);
  await expect(
    page.getByText(
      'Some forms also ask about sexual orientation, being transgender, religion and pronouns. ' +
        'fillfree fills them only where a form asks, and never shows them to an AI.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText('Press 1 or 2', { exact: true })).toBeVisible();
  // The one question asks about the four, so all four of their lines are lit.
  await expect(asking(page)).toHaveText([
    /^Sexual orientation/,
    /^Transgender/,
    /^Religion/,
    /^Pronouns/,
  ]);
  await expect(count(page)).toHaveText('Saved answers 8 of 13');

  // "Answer them now" saves nothing, and asks each in turn.
  await page.keyboard.press('1');
  await expect(question(page, 'How do you describe your sexual orientation?')).toBeFocused();
  await expect(asking(page)).toHaveText([/^Sexual orientation/]);
  await expect(count(page)).toHaveText('Saved answers 8 of 13');
  await expect(answers(page)).toHaveText(BEFORE_MORE);
  const notHere = 'Not here? “Ask me when it comes up” lets you answer each form in its own words.';
  await expect(page.getByText(notHere)).toBeVisible();
  await expect(page.getByText('Press 1 to 8', { exact: true })).toBeVisible();
  await page.keyboard.press('3');

  // A yes-or-no question has no such note.
  await expect(question(page, 'Are you transgender?')).toBeFocused();
  await expect(page.getByText(notHere)).toHaveCount(0);
  // Its "prefer not to say to all of these" answers those of the four still open.
  await page.getByRole('button', { name: 'Prefer not to say to all of these' }).click();
  await isDone(page);
  await expect(count(page)).toHaveText('Saved answers 12 of 13');
  await expect(answers(page)).toHaveText([
    ...BEFORE_MORE,
    'Sexual orientation Lesbian',
    'Transgender Prefer not to say',
    'Religion Prefer not to say',
    'Pronouns Prefer not to say',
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

test('“More about you” can wait for a form: each of the four is left, and its line says so', async ({
  page,
  extensionId,
}) => {
  await atMore(page, extensionId);
  await page.getByRole('button', { name: 'Ask me when it comes up' }).click();

  await isDone(page);
  await expect(count(page)).toHaveText('Saved answers 8 of 13');
  await expect(sheet(page).getByRole('listitem').filter({ hasText: 'Ask me' })).toHaveText([
    'Everywhere else Ask me',
    'Sexual orientation Ask me',
    'Transgender Ask me',
    'Religion Ask me',
    'Pronouns Ask me',
  ]);
  expect(await storedSetting(page, 'answersAskLater')).toEqual([
    'elsewhere',
    'orientation',
    'transgender',
    'religion',
    'pronouns',
  ]);
  // Left, it doesn't come back.
  await page.reload();
  await isDone(page);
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
  await expect(asking(page)).toHaveText(['Transgender Not answered yet']);
  await decline.click();

  await isDone(page);
  await expect(count(page)).toHaveText('Saved answers 7 of 13');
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
  await isDone(page);
  await page.getByRole('main').getByRole('button', { name: 'Back to settings' }).click();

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
  const ethnicity = sheet(page).getByRole('listitem').filter({ hasText: 'Ethnicity' });
  await expect(ethnicity).toHaveText('Ethnicity Black or African, White');
  expect(await stored(page)).toEqual(
    expect.arrayContaining([
      {
        standing: { topic: 'ethnicity', choice: 'groups', groups: ['black', 'white'] },
        words: 'Black or African, White',
      },
    ]),
  );

  // Brought back to change, it starts as they left it; "Prefer not to say" saves at its press.
  await ethnicity.getByRole('button', { name: 'Change Ethnicity' }).click();
  await expect(question(page, asked)).toBeFocused();
  await expect(page.getByText('You said: Black or African, White.')).toBeVisible();
  await expect(groups.getByRole('button', { pressed: true })).toHaveText([
    '2Black or African',
    '7White',
  ]);
  await page.keyboard.press('8');
  await expect(ethnicity).toHaveText('Ethnicity Prefer not to say');
  // Brought back again, "Prefer not to say" is the one ticked.
  await ethnicity.getByRole('button', { name: 'Change Ethnicity' }).click();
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
  await isDone(page);
  // Every question done is the step finished, before "Continue": its segment fills, as a step's does.
  await expect(segment).toHaveAttribute('data-state', 'done');
  await expect(segment).toHaveAttribute('data-filling', '');
  expect(await storedSetting(page, 'onboardingDone')).toContain('answers');
  await page.reload();
  await isDone(page);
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

test('picks a date to start from: today or later, said in words on its line', async ({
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
  await expect(answers(page)).toHaveText([
    NOWHERE,
    'Moving for a job Open to it',
    'Start date From March 3, 2031',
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
  await expect(answers(page).nth(3)).toHaveText('Salary ₦8,000,000 to ₦10,000,000 a year');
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
  await expect(answers(page).nth(3)).toHaveText('Salary £25.50 to £30 an hour');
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
  await expect(question(page, 'Where can you already work?')).toBeVisible();
  await expect(count(page)).toHaveText('Saved answers 0 of 13');
  await expect(asking(page)).toHaveText(['Right to work Not answered yet']);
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
  // A line each from here on, where the one for both was.
  await expect(count(page)).toHaveText('Saved answers 2 of 14');
  await expect(answers(page)).toHaveText([
    'Nigeria No sponsorship needed',
    'United Kingdom I’ll need sponsorship later',
  ]);
  await expect(page.getByRole('status').filter({ hasText: 'Saved:' })).toHaveText(
    'Saved: Work in Nigeria, No sponsorship needed. Work in the United Kingdom, I’ll need sponsorship later.',
  );
  // "Ask me each time" is its own way to leave it for a form.
  await expect(page.getByRole('button', { name: 'Ask me when it comes up' })).toHaveCount(0);
  await page.keyboard.press('1');

  await expect(question(page, 'Would you move for a job?')).toBeFocused();
  await expect(answers(page).nth(2)).toHaveText('Everywhere else I’d need sponsorship');
  expect(await storedSetting(page, 'workIn')).toEqual(['NG', 'GB']);
  const kept = await stored(page);
  expect(kept).toHaveLength(3);
  expect(kept).toEqual(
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

  // Coming back, both are done and on their lines.
  await page.reload();
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  await expect(answers(page)).toHaveCount(3);
});

test('a card that saves leads with its Save, beside the way to leave it; at the end, “Continue” leads', async ({
  page,
  extensionId,
}) => {
  await atAnswersWithResume(page, extensionId);
  /** A button's fill: the primary's cobalt. */
  const fill = (name: string) =>
    page
      .getByRole('button', { name, exact: true })
      .evaluate((button) => getComputedStyle(button).backgroundColor);
  const LEADS = 'rgb(43, 59, 255)';

  await expect(question(page, 'Where can you already work?')).toBeVisible();
  expect(await fill('Save')).toBe(LEADS);
  expect(await fill('Skip the rest')).not.toBe(LEADS);
  // Save is the card's, at its foot beside "Ask me when it comes up", not the box's own button.
  // Measured once the card has risen in: the two are read one after the other.
  await settled(page);
  const save = await page.getByRole('button', { name: 'Save', exact: true }).boundingBox();
  const later = await page.getByRole('button', { name: 'Ask me when it comes up' }).boundingBox();
  if (save === null || later === null) throw new Error('The card’s foot isn’t drawn.');
  expect(Math.abs(save.y + save.height / 2 - (later.y + later.height / 2))).toBeLessThan(1);

  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await answerAll(page, [['And everywhere else?', '1'], ...EVERY]);
  await isDone(page);
  expect(await fill('Continue')).toBe(LEADS);
  await expect(page.getByRole('button', { name: 'Skip the rest' })).toHaveCount(0);
});

test('a line to each question is there from the start, and none moves as answers land', async ({
  page,
  extensionId,
}) => {
  await atAnswersWithResume(page, extensionId);
  await expect(question(page, 'Where can you already work?')).toBeVisible();
  await settled(page);
  const lines = sheet(page).getByRole('listitem');
  await expect(lines).toHaveText(
    [
      'Right to work',
      'Everywhere else',
      'Moving for a job',
      'Start date',
      'Salary',
      'Gender',
      'Ethnicity',
      'Disability',
      'Veteran status',
      'Sexual orientation',
      'Transgender',
      'Religion',
      'Pronouns',
    ].map((label) => `${label} Not answered yet`),
  );
  const tops = () =>
    lines.evaluateAll((all) => all.map((each) => Math.round(each.getBoundingClientRect().top)));
  const before = await tops();

  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await answerAll(page, [
    ['And everywhere else?', '1'],
    ['Would you move for a job?', '1'],
  ]);
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(answers(page)).toHaveCount(3);
  await settled(page);
  expect(await tops()).toEqual(before);
});

/** Each question after where they can work, and a key that answers it. */
const EVERY = [
  ['Would you move for a job?', '1'],
  ['When could you start?', '3'],
  ['What salary are you after?', '1'],
  ['How do you describe your gender?', '4'],
  ['Which of these describe you?', '8'],
  ['Do you have a disability?', '2'],
  ['Are you a veteran?', '2'],
  [MORE, '2'],
] as const;

/** Answers each of `asked` as it takes the keyboard. */
async function answerAll(page: Page, asked: readonly (readonly [string, string])[]) {
  for (const [name, key] of asked) {
    await expect(question(page, name)).toBeFocused();
    await page.keyboard.press(key);
  }
}

test('finishing the step stamps the sheet, once; later, the stamp is simply there', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atAnswers(page, extensionId);
  await page.keyboard.press('1');
  await answerAll(page, EVERY.slice(1, 2));
  // Salary is left for a form, as everywhere else was.
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  await expect(sheet(page).locator('[data-stamp], svg[class*="stamp"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ask me when it comes up' }).click();
  await answerAll(page, EVERY.slice(3));
  await isDone(page);
  await expect(count(page)).toHaveText('Saved answers 11 of 13');
  const stamps = () =>
    page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((each) => each instanceof CSSAnimation && each.animationName.includes('_stamp_'))
          .length,
    );
  expect(await stamps()).toBe(1);
  // Changing an answer then keeping it gives the keyboard back to its line: the end played once.
  const change = sheet(page).getByRole('button', { name: 'Change Start date' });
  await change.click();
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your answers are saved.');
  await page.getByRole('button', { name: 'Keep my answer' }).click();
  await expect(change).toBeFocused();
  expect(await stamps()).toBe(0);

  await page.reload();
  await isDone(page);
  expect(await stamps()).toBe(0);
  // No line's pencil is under it, so each can still be seen and pressed.
  for (const pencil of await sheet(page).getByRole('button').all()) {
    await pencil.click({ trial: true });
  }
});

test('a saved answer can be changed: its card comes back saying what was said, and the new one replaces it', async ({
  page,
  extensionId,
}) => {
  await atAnswers(page, extensionId);
  const change = (label: string) => sheet(page).getByRole('button', { name: `Change ${label}` });
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(answers(page)).toHaveText([NOWHERE, 'Moving for a job Open to it']);

  // A slip: a press saves at once, and it was meant to be "No".
  await change('Moving for a job').click();
  await expect(question(page, 'Would you move for a job?')).toBeFocused();
  await expect(page.getByText('You said: Open to it.', { exact: true })).toBeVisible();
  // Chosen, and quiet: the moment it was saved in doesn't play again.
  const pill = (asked: string, words: string) =>
    page.getByRole('group', { name: asked }).getByRole('button', { name: words });
  await expect(pill('Would you move for a job?', 'Open to it')).toHaveAttribute('data-picked');
  await expect(pill('Would you move for a job?', 'Open to it')).not.toHaveAttribute('data-landing');
  await expect(page.getByRole('button', { name: 'Ask me when it comes up' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Keep my answer' })).toBeVisible();
  // Its own line is the one lit while it's changed.
  await expect(asking(page)).toHaveText(['Moving for a job Open to it']);
  await page.keyboard.press('2');
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(answers(page)).toHaveText([NOWHERE, 'Moving for a job No']);
  expect(await stored(page)).toEqual([
    { standing: { topic: 'moving', choice: 'no' }, words: 'No' },
  ]);

  // "Keep my answer" leaves it as it is, and the step carries on where it was.
  await change('Moving for a job').click();
  await expect(question(page, 'Would you move for a job?')).toBeFocused();
  await page.getByRole('button', { name: 'Keep my answer' }).click();
  await expect(question(page, 'When could you start?')).toBeFocused();
  await expect(answers(page)).toHaveText([NOWHERE, 'Moving for a job No']);

  // A card with fields of its own, brought back, shows the choice pressed now, not the one saved.
  await page.keyboard.press('3');
  await expect(question(page, 'What salary are you after?')).toBeFocused();
  await change('Start date').click();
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
  const change = sheet(page).getByRole('button', { name: 'Change Nigeria' });
  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(question(page, 'And everywhere else?')).toBeFocused();

  await change.click();
  await expect(question(page, 'Where can you already work?')).toBeFocused();
  await expect(
    row(page, 'Nigeria').getByRole('radio', { name: 'No sponsorship needed' }),
  ).toBeChecked();
  await expect(page.getByRole('button', { name: 'Keep my answer' })).toBeVisible();
  await expect(asking(page)).toHaveText(['Nigeria No sponsorship needed']);
  await row(page, 'Nigeria').getByText('I’ll need sponsorship later').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(question(page, 'And everywhere else?')).toBeFocused();
  await expect(answers(page)).toHaveText(['Nigeria I’ll need sponsorship later']);

  // Skipping the rest during a change leaves what's open for a form, never what's saved.
  await change.click();
  await expect(question(page, 'Where can you already work?')).toBeFocused();
  await page.getByRole('button', { name: 'Skip the rest' }).click();
  await expect(page).toHaveURL(/#\/pin$/);
  expect(await storedSetting(page, 'answersAskLater')).not.toContain('work');
});

for (const width of [1440, 1024, 390]) {
  test(`what they said is never cut short, however long, in a window ${String(width)} wide`, async ({
    page,
    extensionId,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await atAnswersWithResume(page, extensionId);
    await row(page, 'Nigeria').getByText('No sponsorship needed').click();
    await page.getByRole('combobox', { name: 'Add a country' }).fill('United K');
    await page.getByRole('option', { name: 'United Kingdom', exact: true }).click();
    await row(page, 'United Kingdom').getByText('I’ll need sponsorship later').click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(answers(page)).toHaveCount(2);
    for (const line of await answers(page).all()) {
      expect(
        await line.locator('strong').evaluate((says) => {
          const { right } = says.getBoundingClientRect();
          const change = says.closest('li')?.querySelector('button')?.getBoundingClientRect();
          return says.scrollWidth <= says.clientWidth && right <= (change?.left ?? 0);
        }),
      ).toBe(true);
    }
  });
}

test('the sheet lies beside the question in a wide window, all of it in view, and under it in a narrow one', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await atAnswersWithResume(page, extensionId);
  const asked = page.getByRole('region', { name: 'Where can you already work?' });
  const save = asked.getByRole('button', { name: 'Save', exact: true });
  const boxOf = async (element: Locator) => {
    const box = await element.boundingBox();
    if (box === null) throw new Error('It isn’t drawn.');
    return { ...box, right: box.x + box.width, foot: box.y + box.height };
  };
  await settled(page);
  let [card, lines] = [await boxOf(asked), await boxOf(sheet(page))];
  expect(lines.x).toBeGreaterThan(card.right);
  expect(lines.foot).toBeLessThanOrEqual(900);

  // Too narrow for both: the question first, all of it in the window here, and the sheet under it.
  await page.setViewportSize({ width: 800, height: 900 });
  await settled(page);
  [card, lines] = [await boxOf(asked), await boxOf(sheet(page))];
  expect(lines.y).toBeGreaterThan(card.foot);
  expect((await boxOf(save)).foot).toBeLessThanOrEqual(900);
  // On a phone, under the step's title, its question.
  await page.setViewportSize({ width: 390, height: 844 });
  await settled(page);
  expect((await boxOf(asked.getByRole('heading'))).foot).toBeLessThanOrEqual(844);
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
  await expect(answers(page)).toHaveText([NOWHERE]);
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
  const letGo = await holdMoment(page);
  await page.keyboard.press('1');
  await expect(question(page, 'When could you start?')).toBeFocused();

  // The picture is the card as it was, the same element, so its pill's fill and check play on
  // from the press rather than starting over once the answer is saved.
  await expect(page.locator('[inert] [data-pressed-here][data-landing]')).toHaveCount(1);
  // SPEC 4.1: the pill fills from the left and its check pops, the answer is written on its line
  // and the next line lights, the count turns over, and the card answered fades as the next comes
  // in.
  expect(await playing(page, 'pick-fill')).toBe(1);
  expect(await playing(page, '_pop_')).toBe(1);
  expect(await playing(page, '_fills_')).toBe(2);
  expect(await playing(page, '_out_')).toBe(2);
  expect(await playing(page, '_in_')).toBe(2);
  // The card answered is a picture, out of reach: its keys and buttons are gone.
  await expect(page.locator('[inert]')).toHaveCount(1);
  await letGo();
  await page.keyboard.press('2');
  await expect(question(page, 'What salary are you after?')).toBeFocused();

  await expect(count(page)).toHaveText('Saved answers 3 of 13');
  await expect(page.locator('[inert]')).toHaveCount(0);
  expect((await stored(page)).map(({ words }) => words)).toEqual(
    expect.arrayContaining(['Open to it', 'In two weeks']),
  );
});

test('an answer is written where its question was, and the next line lights as its question comes in', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atAnswers(page, extensionId);
  await expect(question(page, 'Would you move for a job?')).toBeVisible();
  const line = (label: string) => sheet(page).getByRole('listitem').filter({ hasText: label });
  const where = await line('Moving for a job').boundingBox();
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
  /** How much of a mark is still to come, from its right, in hundredths. */
  const toCome = (mark: Locator, pseudo?: string) =>
    mark.evaluate((element, of) => {
      const { clipPath } = getComputedStyle(element, of);
      return Number(/^inset\(0\S* ([\d.]+)%/.exec(clipPath)?.[1] ?? 0);
    }, pseudo);
  const says = line('Moving for a job').locator('strong');
  const next = line('Start date').locator('[class*="blank"]');
  // From the press, its line is where it was, and its answer not yet on it.
  await at(0);
  expect(Math.abs(((await line('Moving for a job').boundingBox())?.y ?? 0) - (where?.y ?? 0))).toBe(
    0,
  );
  expect(await toCome(says)).toBe(100);
  // While it's being written, the next line waits for its question.
  await at(600);
  expect(await toCome(says)).toBeLessThan(5);
  expect(await toCome(next, '::after')).toBe(100);
  await at(2000);
  expect(await toCome(says)).toBe(0);
  expect(await toCome(next, '::after')).toBe(0);
});

test('the countries land as an answer does: each written after the one before, as the card fades', async ({
  page,
  extensionId,
}) => {
  await withMotion(page);
  await atAnswersWithResume(page, extensionId);
  await row(page, 'Nigeria').getByText('No sponsorship needed').click();
  await page.getByRole('combobox', { name: 'Add a country' }).fill('Canada');
  await page.getByRole('option', { name: 'Canada', exact: true }).click();
  await row(page, 'Canada').getByText('I’ll need sponsorship later').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(question(page, 'And everywhere else?')).toBeFocused();
  await expect(answers(page).nth(0).locator('strong')).toHaveAttribute('data-at', '2');
  await expect(answers(page).nth(1).locator('strong')).toHaveAttribute('data-at', '3');
  // The card saved is a picture of its rows as answered, out of reach, fading as the next comes
  // in. Hidden from screen readers on purpose, so asked for with what's hidden.
  await expect(page.locator('[inert]')).toContainText('Where can you already work?');
  await expect(
    page.locator('[inert]').getByRole('radiogroup', { name: 'Canada', includeHidden: true }),
  ).toHaveCount(1);
  await expect(page.locator('[inert]')).toHaveCount(0);
  await expect(count(page)).toHaveText('Saved answers 2 of 14');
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
  await expect(answers(page)).toHaveText([NOWHERE, 'Moving for a job Open to it']);
  expect(await playing(page, 'pick|_pop_|_fills_|_out_|_in_')).toBe(0);
  await expect(count(page)).toHaveText('Saved answers 2 of 13');
});
