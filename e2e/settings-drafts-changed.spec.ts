import { expect, test } from './fixtures';
import { putRecord, readStore } from './storage';

/*
 * Settings' line on the drafts they changed (DESIGN 7; SPEC 4.14's voice profile), in the built
 * extension: read from the store, counted in how they write, then forgotten and put back.
 */

/** A made-up deckhand's story, the one their changes were made from: one sentence of six words. */
const STORY = {
  id: 'story-fog',
  createdAt: 1,
  updatedAt: 1,
  profileId: null,
  shelf: 'stories',
  label: 'Brought the ferry home in fog',
  words: 'We sailed home through the fog.',
  where: { kind: 'job', name: 'Harbour Ferries' },
  taps: [],
  facts: [],
  when: null,
  questionKinds: ['a-time-when', 'lead'],
  people: [],
  exactFigures: false,
  private: false,
  source: 'typed',
  uses: [],
};

/** The `at`th change they made to a draft from it: two sentences of six words, as each is. */
const change = (at: number) => ({
  id: `change-${String(at)}`,
  createdAt: at,
  updatedAt: at,
  profileId: null,
  entryId: STORY.id,
  question: 'Tell us about a time you took the lead.',
  kind: 'a-time-when',
  theme: 'lead',
  drafted: 'I led the crossing through thick fog, steering by radar alone.',
  filled: 'We crossed the bay in fog. The radar kept us all safe.',
});

const SIX = 'From your writing: about 6 words a sentence.';

test('says it learns from the drafts they changed, and forgets them all, with an Undo that puts them back', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/applying`);
  const section = page.getByRole('region', { name: 'How fillfree writes as you' });
  await expect(section).toBeVisible();
  await putRecord(page, 'fillfree', 'bank', STORY);
  for (const at of [1, 2, 3]) await putRecord(page, 'fillfree', 'changes', change(at));
  await page.reload();

  const sentences = section.getByRole('radiogroup', { name: 'Sentences', exact: true });
  await expect(
    section.getByText(
      'Learned from 3 drafts you changed. Your latest changes go to your AI as examples when it answers a similar question.',
    ),
  ).toBeVisible();
  // What they filled in is their writing: six sentences of six words, with the story's one.
  await expect(sentences).toHaveAccessibleDescription(SIX);

  await section.getByRole('button', { name: 'Forget them' }).click();
  await expect(page.getByText('fillfree forgot the 3 drafts you changed.')).toBeVisible();
  await expect(section.getByRole('heading', { name: 'How fillfree writes as you' })).toBeFocused();
  await expect(section.getByText(/^Learned from/u)).toHaveCount(0);
  // The story alone is too little to say how long their sentences run: the row folds into the line.
  await expect(sentences).toHaveCount(0);
  await expect(
    section.getByText(/^Not enough of your writing to tell yet: Sentences\b/u),
  ).toBeVisible();
  expect(await readStore(page, 'fillfree', 'changes')).toEqual([]);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(section.getByText(/^Learned from 3 drafts you changed\./u)).toBeVisible();
  await expect(section.getByRole('button', { name: 'Forget them' })).toBeFocused();
  await expect(sentences).toHaveAccessibleDescription(SIX);
  expect(await readStore(page, 'fillfree', 'changes')).toHaveLength(3);
});
