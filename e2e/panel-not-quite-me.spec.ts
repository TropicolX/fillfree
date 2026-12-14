import type { BrowserContext, Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { voiceLines } from '../src/writing/voice';
import { CHANGES_WORDS, FOUND_WORDS } from '../src/writing/write';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume, putSetting, storedSetting } from './onboarding-steps';
import {
  cardIn,
  GREENHOUSE_LEAD,
  GREENHOUSE_STORIES,
  panelBeside,
  runStatus,
  skipCard,
  type StandIn,
} from './sites';
import { putRecord, readStore } from './storage';
import { applicationName } from '../src/tracker/record';

/*
 * How fillfree learns to write as them, end to end (SPEC 4.14: the voice profile, and "their edits
 * teach it"; DESIGN 6 and 7). Two of the Greenhouse stand-in's postings ask about taking the lead,
 * each in its own words, and a story of theirs answers both, with an Anthropic key's stand-in as
 * their AI. Nothing reaches a real AI. A story a draft filled in was written from names that
 * application among those it was used in (SPEC 4.14).
 */

const LED = 'Tell us about a time you took the lead on a crossing.';
const CHARGE = 'Tell us about a time you took charge of a crew.';

/** A made-up deckhand's story on the question's theme, as the bank keeps one: every field. */
const STORY = {
  id: 'lead',
  createdAt: 1,
  updatedAt: 1,
  profileId: null,
  shelf: 'stories',
  label: 'Took the night crossing',
  words: 'The skipper was ill, so I took the crossing.',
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

/** What their AI's stand-in writes, a draft a request, in turn. */
const DRAFTED = 'I assumed command of the night crossing when the skipper became unwell.';
const SECOND = 'I assumed responsibility for the crossing in the skipper’s absence.';
const AGAIN = 'The skipper was ill, so I took the night crossing over.';
/** The first draft as they changed it before filling it in. */
const FILLED = 'The skipper was ill. I took the night crossing and got us all home.';

/** Every piece of text in a request, a line each. */
const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'object' && value !== null
      ? Object.values(value).map(textOf).join('\n')
      : '';

/**
 * Their Anthropic key's stand-in as a side panel asks it: each request to write an answer gets the
 * next of `drafts`. Gives back each such request's text.
 */
async function serveAnthropic(panel: Page, drafts: string[]) {
  const writings: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const writes = JSON.stringify(sent.output_config ?? {}).includes('"parts"');
    if (writes) writings.push(textOf(sent));
    const answer = writes ? { parts: [drafts.shift() ?? ''] } : {};
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return writings;
}

/** The side panel beside a posting, filled, at the card for its question about taking the lead. */
async function atTheLead(
  context: BrowserContext,
  extensionId: string,
  [site, question]: readonly [StandIn, string],
  drafts: string[],
) {
  const { panel, job } = await panelBeside(context, extensionId, site);
  const writings = await serveAnthropic(panel, drafts);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const card = cardIn(panel);
  const heading = card.getByRole('heading');
  while ((await heading.textContent()) !== question) await skipCard(panel);
  return { panel, job, writings, card, box: card.getByRole('textbox', { name: question }) };
}

/** Settings' "How fillfree writes as you", and one of its traits' rows. */
const howYouWrite = (page: Page) =>
  page.getByRole('region', { name: 'How fillfree writes as you' });
const row = (page: Page, name: string) =>
  howYouWrite(page).getByRole('radiogroup', { name, exact: true });

/** How a request says an end of a trait, as chosen where their writing doesn't show it. */
const said = (end: Parameters<typeof voiceLines>[1]) => voiceLines({}, end).join(' ');
/** How a request says everyday words where their writing shows them, quoting what they filled in. */
const EVERYDAY_GOT = /^Everyday words[^\n]*“got”/mu;

test.use({ grantedSites: [API_SITES.anthropic] });

test('learns from a changed draft, a choice in Settings and “Not quite me”, and the next request for a question like it carries all three', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  await putRecord(page, 'fillfree', 'bank', STORY);
  // Past the first three cards that show two versions to pick from (DESIGN 6): each draft is one.
  await putSetting(page, 'twoVersionsShown', 3);

  // One application: the draft from their story, changed before it's filled in.
  const first = await atTheLead(context, extensionId, [GREENHOUSE_STORIES, LED], [DRAFTED]);
  await expect(first.box).toHaveValue(DRAFTED);
  expect(first.writings).toHaveLength(1);
  expect(first.writings[0]).not.toContain(CHANGES_WORDS);
  await first.box.fill(FILLED);
  await first.card.getByRole('button', { name: 'Fill it in' }).click();
  await expect(first.card.getByRole('heading', { name: LED })).toHaveCount(0);
  // Kept with its before and after, and the kind of question it was for.
  await expect.poll(() => readStore(page, 'fillfree', 'changes')).toHaveLength(1);
  const [kept] = (await readStore(page, 'fillfree', 'changes')) as string[];
  expect(await readStore(page, 'fillfree', 'changes', kept)).toMatchObject({
    entryId: STORY.id,
    question: LED,
    kind: 'a-time-when',
    theme: 'lead',
    drafted: DRAFTED,
    filled: FILLED,
  });
  await first.panel.close();
  await first.job.close();

  // Settings: how fillfree writes as them, from their writing and the change, and a choice.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  await expect(howYouWrite(page)).toBeVisible();
  // In plain words, from the resume, the story and what they filled in: "got" is theirs alone.
  await expect(row(page, 'Sentences')).toHaveAccessibleDescription(
    'From your writing: about 9 words a sentence.',
  );
  await expect(row(page, 'Words')).toHaveAccessibleDescription('From your writing, like “got”.');
  await expect(howYouWrite(page).getByText(/^Learned from 1 draft you changed\./u)).toBeVisible();
  await row(page, 'Contractions').getByText('Write words out', { exact: true }).click();
  await expect(row(page, 'Contractions')).toHaveAccessibleDescription('Your choice.');
  await expect.poll(() => storedSetting(page, 'voiceChosen')).toEqual({ contractions: 'in-full' });

  // Another application, asking about taking the lead in other words: its request has the change
  // as an example, and the choice in how they write.
  const second = await atTheLead(context, extensionId, [GREENHOUSE_LEAD, CHARGE], [SECOND, AGAIN]);
  await expect(second.box).toHaveValue(SECOND);
  expect(second.writings).toHaveLength(1);
  const asked = second.writings[0] ?? '';
  for (const line of [CHANGES_WORDS, DRAFTED, FILLED, said({ contractions: 'in-full' })]) {
    expect(asked).toContain(line);
  }
  expect(asked).not.toContain(FOUND_WORDS.formal);
  // What they filled in is their writing: its everyday word is quoted in how they write.
  expect(asked).toMatch(EVERYDAY_GOT);

  // "Not quite me", too formal: written again in everyday words, saying why.
  await second.card.getByRole('button', { name: 'Not quite me' }).click();
  await second.card.getByRole('button', { name: 'Too formal' }).click();
  await expect(second.box).toHaveValue(AGAIN);
  await expect(second.box).toBeFocused();
  await expect(
    second.card.getByRole('status').filter({ hasText: 'I’ll use everyday words from now on.' }),
  ).toHaveCount(1);
  await expect(second.card.getByRole('button', { name: 'Not quite me' })).toHaveCount(0);
  expect(second.writings).toHaveLength(2);
  const again = second.writings[1] ?? '';
  for (const line of [FOUND_WORDS.formal, said({ contractions: 'in-full' }), CHANGES_WORDS]) {
    expect(again).toContain(line);
  }
  // Everyday words as their choice now, which their writing shows too, so its example stays.
  expect(again).toMatch(EVERYDAY_GOT);
  await expect
    .poll(() => storedSetting(page, 'voiceChosen'))
    .toEqual({ contractions: 'in-full', tone: 'everyday' });

  // Settings show the reason's choice as theirs, beside the one they made there.
  await page.reload();
  for (const [name, choice] of [
    ['Words', 'Everyday'],
    ['Contractions', 'Write words out'],
  ] as const) {
    await expect(row(page, name)).toHaveAccessibleDescription('Your choice.');
    await expect(row(page, name).getByRole('radio', { name: choice, exact: true })).toBeChecked();
  }
});

test('a story a filled-in draft was written from shows that application under “Used in”', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  await putRecord(page, 'fillfree', 'bank', STORY);
  await putSetting(page, 'twoVersionsShown', 3);

  const at = await atTheLead(context, extensionId, [GREENHOUSE_STORIES, LED], [DRAFTED]);
  await expect(at.box).toHaveValue(DRAFTED);
  await at.card.getByRole('button', { name: 'Fill it in' }).click();
  await expect(at.card.getByRole('heading', { name: LED })).toHaveCount(0);

  // The story notes the application's record, once, as the answer is kept there.
  const story = async () => (await readStore(page, 'fillfree', 'bank', STORY.id)) as typeof STORY;
  await expect.poll(async () => (await story()).uses).toHaveLength(1);
  const [use] = (await story()).uses as { applicationId: string; at: number }[];
  const record = (await readStore(page, 'fillfree', 'records', use?.applicationId)) as {
    title: string;
    address: string;
    answers: unknown[];
  };
  expect(record.answers).toEqual([{ question: LED, answer: DRAFTED }]);
  await at.panel.close();
  await at.job.close();

  // The stories page names it there, with the day.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/stories`);
  await page.getByRole('link', { name: STORY.label }).click();
  const day = await page.evaluate(
    (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    use?.at ?? 0,
  );
  await expect(page.getByRole('region', { name: 'Used in' })).toHaveText(
    `Used in${applicationName(record)}${day}`,
  );
});
