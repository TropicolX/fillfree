import type { Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { ENDS, voiceLines, type VoiceChoice } from '../src/writing/voice';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume, storedSetting } from './onboarding-steps';
import { cardIn, GREENHOUSE_STORIES, panelBeside, runStatus, skipCard } from './sites';
import { putRecord } from './storage';

/*
 * A question's first drafts as two versions to pick from, end to end (SPEC 4.14: "First drafts
 * come as two short versions with "which sounds more like you?", up to three times"; DESIGN 6,
 * "Two versions, the first three times"). Beside the Greenhouse stand-in's posting that asks about
 * a time four times, each answered by a story of theirs, with an Anthropic key's stand-in as their
 * AI. Nothing reaches a real AI.
 */

const QUESTIONS = [
  'Tell us about a time you took the lead on a crossing.',
  'Tell us about a time you disagreed with a crew mate.',
  'Tell us about a time something went wrong on a crossing.',
  'Tell us about a time you helped someone new find their feet.',
] as const;

/** A story of theirs on one of the questions' themes, as the bank keeps one: every field. */
const story = (id: string, theme: string, label: string, words: string) => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  profileId: null,
  shelf: 'stories',
  label,
  words,
  where: { kind: 'job', name: 'Harbour Ferries' },
  taps: [],
  facts: [],
  when: null,
  questionKinds: ['a-time-when', theme],
  people: [],
  exactFigures: false,
  private: false,
  source: 'typed',
  uses: [],
});
/*
 * Short sentences, and "I" alone: too little of their writing to say how they write, or what it
 * says at a trait's end. Every trait is left to ask about, so a fourth card's one draft is the
 * count's doing, not a trait's.
 */
const STORIES = [
  story('lead', 'lead', 'Took the night crossing', 'The skipper was ill, so I took the crossing.'),
  story('rota', 'disagreement', 'Pushed back on the rota', 'I pushed back on a short rota.'),
  story(
    'rope',
    'mistake',
    'Left a rope unchecked',
    'I left a rope unchecked and the ferry drifted.',
  ),
  story('deckhand', 'helping', 'Showed a deckhand round', 'I sat with a new deckhand each night.'),
];

/** What their AI's stand-in writes: two versions of a story, or one draft. */
const FIRST = 'When the skipper fell ill, I took the night crossing.';
const SECOND = 'The skipper fell ill. I took the night crossing over.';
const ONE = 'I took the night crossing when the skipper fell ill.';

/** Each end of a trait by the line a request says it in, where two versions differ in it. */
const LINES = new Map<string, VoiceChoice>(
  Object.values(ENDS).flatMap((ends) => ends.map((end) => [voiceLines({}, end).join(' '), end])),
);
/**
 * How a request's voice says an end, whether as chosen or as their writing shows it: its line up
 * to the first comma or full stop ("Long sentences", "Uses contractions").
 */
const heard = (end: VoiceChoice): string => voiceLines({}, end).join(' ').split(/[,.]/u)[0] ?? '';
/** The other end of the trait an end is at. */
const otherEnd = (end: VoiceChoice): VoiceChoice | undefined =>
  Object.values(ENDS)
    .find((ends) => ends.some((each) => heard(each) === heard(end)))
    ?.find((each) => heard(each) !== heard(end));

/** Every piece of text in a request, a line each. */
const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'object' && value !== null
      ? Object.values(value).map(textOf).join('\n')
      : '';

/** A request to write an answer, as their AI's stand-in got it, and the two lines it asked for. */
interface Writing {
  text: string;
  versions?: readonly [VoiceChoice | undefined, VoiceChoice | undefined];
}

/**
 * Their Anthropic key's stand-in as the side panel asks it: two versions where a request asks for
 * two, one draft where it asks for one. Gives back each request to write an answer.
 */
async function serveAnthropic(panel: Page) {
  const writings: Writing[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const format = JSON.stringify(sent.output_config ?? {});
    const text = textOf(sent);
    const two = /The first: (.+?) The second: (.+?) Everything else/u.exec(text);
    if (format.includes('"first"') || format.includes('"parts"')) {
      writings.push({
        text,
        ...(two === null ? {} : { versions: [LINES.get(two[1] ?? ''), LINES.get(two[2] ?? '')] }),
      });
    }
    const answer = format.includes('"first"')
      ? { first: { parts: [FIRST] }, second: { parts: [SECOND] } }
      : format.includes('"parts"')
        ? { parts: [ONE] }
        : {};
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return writings;
}

/** Each trait's row in Settings' "How fillfree writes as you", and each end's choice in it. */
const ROWS: Record<string, string> = {
  sentences: 'Sentences',
  contractions: 'Contractions',
  tone: 'Words',
  self: '“I” or “we”',
};
const CHOICES: Record<string, string> = {
  short: 'Short',
  long: 'Long',
  use: 'Use them',
  'in-full': 'Write words out',
  everyday: 'Everyday',
  formal: 'Formal',
  i: '“I”',
  we: '“We” as often',
};

test.use({ grantedSites: [API_SITES.anthropic] });

test('asks which sounds more like them on the first three drafts and not after, and keeps each pick in how fillfree writes as them', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  for (const each of STORIES) await putRecord(page, 'fillfree', 'bank', each);
  const { panel } = await panelBeside(context, extensionId, GREENHOUSE_STORIES);
  const writings = await serveAnthropic(panel);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const card = cardIn(panel);
  const heading = card.getByRole('heading');

  const picks: VoiceChoice[] = [];
  for (const [at, question] of QUESTIONS.slice(0, 3).entries()) {
    while ((await heading.textContent()) !== question) await skipCard(panel);
    await expect(card.getByText('Which sounds more like you?')).toBeVisible();

    // One request for the two, at the two ends of a trait not asked about yet.
    expect(writings).toHaveLength(at + 1);
    const { text, versions } = writings[at] ?? { text: '' };
    const [first, second] = versions ?? [];
    expect(first, `the first for “${question}”`).toBeDefined();
    expect(otherEnd(first ?? {}), `the second for “${question}”`).toEqual(second);
    expect(picks.map(heard)).not.toContain(heard(first ?? {}));
    // What they picked before is already how fillfree writes as them, over what it found.
    for (const each of picks) {
      expect(text).toContain(heard(each));
      expect(text).not.toContain(heard(otherEnd(each) ?? {}));
    }

    // The second on the second card; the first on the others.
    const [name, picked, words] =
      at === 1 ? ['Second version', second, SECOND] : ['First version', first, FIRST];
    await card.getByRole('group', { name }).getByRole('button', { name: 'Use this one' }).click();
    const box = card.getByRole('textbox', { name: question });
    await expect(box).toHaveValue(words);
    await expect(box).toBeFocused();
    picks.push(picked ?? {});
    await expect
      .poll(() => storedSetting(page, 'voiceChosen'))
      .toEqual(Object.assign({}, ...picks));
    // And it says what it learned, for a screen reader too.
    await expect(card.getByRole('status').filter({ hasText: /from now on\.$/u })).toHaveCount(1);
    await card.getByRole('button', { name: 'Fill it in' }).click();
    // Gone before the next is looked for, so no Skip lands on the card after it.
    await expect(card.getByRole('heading', { name: question })).toHaveCount(0);
  }

  // Three shown and counted. The fourth draft is one, with no question to pick.
  await expect.poll(() => storedSetting(page, 'twoVersionsShown')).toBe(3);
  const last = QUESTIONS[3];
  while ((await heading.textContent()) !== last) await skipCard(panel);
  await expect(card.getByRole('textbox', { name: last })).toHaveValue(ONE);
  await expect(
    card.getByText('Your AI wrote this. Change anything before you fill it in.'),
  ).toBeVisible();
  await expect(card.getByText('Which sounds more like you?')).toHaveCount(0);
  expect(writings.map(({ versions }) => versions !== undefined)).toEqual([true, true, true, false]);
  for (const each of picks) expect(writings[3]?.text).toContain(heard(each));
  expect(await storedSetting(page, 'twoVersionsShown')).toBe(3);

  // Settings show each pick as theirs.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const section = page.getByRole('region', { name: 'How fillfree writes as you' });
  for (const each of picks) {
    const [[trait, end] = []] = Object.entries(each);
    const row = section.getByRole('radiogroup', {
      name: ROWS[trait ?? ''] ?? '',
      exact: true,
    });
    await expect(row).toHaveAccessibleDescription('Your choice.');
    await expect(
      row.getByRole('radio', { name: CHOICES[end ?? ''] ?? '', exact: true }),
    ).toBeChecked();
  }
});
