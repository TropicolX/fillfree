import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { bankShelf } from './onboarding-steps';
import { putRecord } from './storage';

/*
 * The "your stories" page (SPEC 4.14: "view, edit, merge, delete, mark private, see where each was
 * used, and coverage of common question kinds"), in the real extension with no AI connected, on a
 * made-up deck officer's bank: each action end to end, checked in what fillfree stored, and the
 * coverage changing as a story of a kind they had none of is added.
 */

/** A story as the bank keeps it. */
const entry = (id: string, at: number, over: Record<string, unknown>) => ({
  id,
  createdAt: at,
  updatedAt: at,
  profileId: null,
  shelf: 'stories',
  label: '',
  words: '',
  where: null,
  taps: [],
  facts: [],
  questionKinds: ['a-time-when'],
  people: [],
  exactFigures: false,
  private: false,
  source: 'typed',
  uses: [],
  ...over,
});

/** When the ferry story was used: two days ago. */
const USED_AT = Date.now() - 2 * 24 * 60 * 60 * 1000;

const FOG = entry('fog', 4, {
  label: 'Brought the evening ferry in on one engine',
  words: 'Two engines went down off the point on the last crossing of the day.',
  where: { kind: 'job', name: 'Harbour Ferries' },
  facts: [
    { id: 'f1', text: 'two engines down', confirmed: true },
    { id: 'f2', text: 'brought 40 people in on one engine', confirmed: true },
  ],
  questionKinds: ['a-time-when', 'lead'],
  uses: [{ applicationId: 'app1', at: USED_AT }],
});
const AGAIN = entry('again', 3, {
  label: 'The night the engines went',
  words: 'We lost both engines off the point and limped in on the spare.',
  where: { kind: 'job', name: 'Harbour Ferries' },
  facts: [
    { id: 'f1', text: 'brought about 38 people in on one engine', confirmed: true },
    { id: 'f2', text: 'a pilot boat met us at the breakwater', confirmed: true },
  ],
});
const DRILL = entry('drill', 2, {
  label: 'Ran the winter lifeboat drill',
  where: { kind: 'job', name: 'Island Lines' },
  facts: [{ id: 'f1', text: 'every crew through it in a week', confirmed: true }],
  questionKinds: ['a-time-when', 'helping'],
});

/** The application the ferry story was used in, as the tracker keeps it. */
const APPLICATION = {
  id: 'app1',
  createdAt: USED_AT,
  updatedAt: USED_AT,
  address: 'https://careers.example.com/jobs/first-officer',
  title: 'First officer, Coastal Crossings',
  stage: 'applied',
  by: 'agent',
  documents: [],
  answers: [],
  sentAt: USED_AT,
};

const MISTAKE =
  'I misread the tide table and we missed the tide by an hour, so I made a second check part of every crossing.';

interface Kept {
  id: string;
  label: string;
  words: string;
  facts: { text: string; confirmed: boolean }[];
  questionKinds: string[];
  private: boolean;
  uses: { applicationId: string }[];
}

const stories = async (page: Page) => (await bankShelf(page, 'stories')) as Kept[];
const kept = async (page: Page, id: string) => (await stories(page)).find((each) => each.id === id);
const covering = (page: Page) => page.getByRole('region', { name: /^Common questions \d of 7$/ });
const themeRow = (page: Page, name: string) =>
  covering(page).getByRole('listitem').filter({ hasText: name });
const open = async (page: Page, title: string) => {
  await page
    .getByRole('region', { name: /^Your stories/ })
    .getByRole('link', { name: title })
    .click();
  await expect(page.getByRole('heading', { name: title, level: 2 })).toBeFocused();
};
const back = (page: Page) => page.getByRole('link', { name: 'Back to your stories' }).click();

test('every action on a story, end to end, and the coverage changing with a story of a kind that had none', async ({
  page,
  extensionId,
}) => {
  const url = `chrome-extension://${extensionId}/dashboard.html#/stories`;
  await page.goto(url);
  for (const each of [FOG, AGAIN, DRILL]) await putRecord(page, 'fillfree', 'bank', each);
  await putRecord(page, 'fillfree', 'records', APPLICATION);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your stories 3' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Common questions 2 of 7' })).toBeVisible();

  // View, and where it was used: the ferry story whole, with the application that answered with it.
  await open(page, 'Brought the evening ferry in on one engine');
  await expect(page.getByText('Two engines went down off the point')).toBeVisible();
  // How strong it is: told with no "I" and no ending, a number in its words.
  await expect(
    page.getByText('2 of 4 parts. Your part and how it ended would make it stronger.'),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Facts' })).toHaveText(
    'Factstwo engines downbrought 40 people in on one engine',
  );
  // As the page says it, with its year where that was last year.
  const day = await page.evaluate((at) => {
    const then = new Date(at);
    return then.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      ...(then.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
    });
  }, USED_AT);
  await expect(page.getByRole('region', { name: 'Used in' })).toHaveText(
    `Used inFirst officer, Coastal Crossings${day}`,
  );

  // Edit: a new name and a fact added, kept in the bank.
  await page.getByRole('button', { name: 'Edit story' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Brought the last ferry in on one engine');
  await page.getByRole('textbox', { name: 'Add a fact' }).fill('no one hurt');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Edit story' })).toBeFocused();
  await expect
    .poll(async () => {
      const fog = await kept(page, 'fog');
      return [fog?.label, fog?.facts.map(({ text }) => text)];
    })
    .toEqual([
      'Brought the last ferry in on one engine',
      ['two engines down', 'brought 40 people in on one engine', 'no one hurt'],
    ]);

  // Merge: the other telling of that night, the person saying which head count is right.
  await page.getByRole('button', { name: 'Merge another story' }).click();
  const merging = page.getByRole('group', { name: 'Merge another story into this one' });
  await merging.getByText('The night the engines went', { exact: true }).click();
  await merging.getByText('brought about 38 people in on one engine', { exact: true }).click();
  await page.getByRole('button', { name: 'Merge stories' }).click();
  await expect(page.getByRole('region', { name: 'notifications' })).toContainText(
    'Stories merged.',
  );
  await expect
    .poll(async () => (await stories(page)).map(({ id }) => id).sort())
    .toEqual(['drill', 'fog']);
  const merged = await kept(page, 'fog');
  expect(merged?.facts.map(({ text }) => text)).toEqual([
    'two engines down',
    'no one hurt',
    'brought about 38 people in on one engine',
    'a pilot boat met us at the breakwater',
  ]);
  expect(merged?.words).toBe(
    'Two engines went down off the point on the last crossing of the day.\n\n' +
      'We lost both engines off the point and limped in on the spare.',
  );
  expect(merged?.uses.map(({ applicationId }) => applicationId)).toEqual(['app1']);

  // Mark private: kept out of answers, so it no longer covers "Taking the lead".
  await page.getByText('Keep private', { exact: true }).click();
  await expect.poll(async () => (await kept(page, 'fog'))?.private).toBe(true);
  await back(page);
  await expect(themeRow(page, 'Taking the lead')).toHaveText(
    'Taking the lead1 private storyTell one',
  );
  await expect(page.getByRole('heading', { name: 'Common questions 1 of 7' })).toBeVisible();

  // Delete, and "Undo" puts it back.
  await open(page, 'Ran the winter lifeboat drill');
  await page.getByRole('button', { name: 'Edit story' }).click();
  await page.getByRole('button', { name: 'Delete story' }).click();
  await expect(page.getByRole('heading', { name: 'Your stories 1' })).toBeFocused();
  await expect.poll(async () => (await kept(page, 'drill')) === undefined).toBe(true);
  await expect(page.getByRole('heading', { name: 'Common questions 0 of 7' })).toBeVisible();
  await page
    .getByRole('region', { name: 'notifications' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect
    .poll(async () => (await kept(page, 'drill'))?.label)
    .toBe('Ran the winter lifeboat drill');
  await expect(page.getByRole('heading', { name: 'Common questions 1 of 7' })).toBeVisible();

  // The coverage: "A mistake" had no story. One told from its "Tell one" is on it, and it's covered.
  await expect(themeRow(page, 'A mistake')).toHaveText(
    'A mistakeSomething you shipped that brokeTell one',
  );
  await themeRow(page, 'A mistake').hover();
  await themeRow(page, 'A mistake').getByRole('button', { name: 'Tell one' }).click();
  await page.getByRole('textbox', { name: 'What happened?' }).fill(MISTAKE);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'These are right' }).click();
  await expect(page.getByRole('heading', { name: 'Common questions 2 of 7' })).toBeFocused();
  await expect(themeRow(page, 'A mistake')).toHaveText(
    'A mistakeI misread the tide table and we missed the tide by an hour',
  );
  await expect(page.getByText('Kept a story about a mistake.')).toBeVisible();
  const told = (await stories(page)).find(({ id }) => !['fog', 'drill'].includes(id));
  expect(told?.questionKinds).toEqual(['a-time-when', 'mistake']);
  expect(told?.facts.every(({ confirmed }) => confirmed)).toBe(true);
  expect(told?.facts.length).toBeGreaterThan(0);
});
