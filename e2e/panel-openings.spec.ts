import type { BrowserContext, Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { answerWith, connectAnthropic } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import {
  cardIn,
  GREENHOUSE_LEAD,
  GREENHOUSE_STORIES,
  panelBeside,
  runStatus,
  skipTo,
  type StandIn,
} from './sites';
import { putRecord, readStore } from './storage';
import { asksToTell, toldAs } from './told';

/*
 * Openings that vary across applications, end to end (SPEC 4.14: "the same question across
 * applications opens differently"). Two of the Greenhouse stand-in's postings ask about taking the
 * lead, each in its own words, and a story of theirs answers both, with an Anthropic key's
 * stand-in as their AI telling it three ways at the second, of which one opens otherwise than the
 * first did. Nothing reaches a real AI.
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

/** The draft at the first posting, filled in as written. */
const FIRST = 'I took the crossing when the skipper was ill.';
/** What's written at the second: two that open as the first did, then one that doesn't. */
const SAME = 'I took the crossing when the skipper was ill. I was worried about everyone on board.';
const SAME_AGAIN = 'I took the crossing when the skipper was ill. I was worried about the ramp.';
const OTHERWISE =
  'When the skipper was ill, I took the crossing. I was worried about everyone on board.';

/** Every piece of text in a request, a line each. */
const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'object' && value !== null
      ? Object.values(value).map(textOf).join('\n')
      : '';

/**
 * Their Anthropic key's stand-in as a side panel asks it: a request to write an answer gets
 * `versions`. Gives back each such request's text, in turn, and how many asked to rewrite one.
 */
async function serveAnthropic(context: BrowserContext, versions: string[]) {
  const asked: { writes: string[]; rewrites: number } = { writes: [], rewrites: 0 };
  await context.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const schema = JSON.stringify(sent.output_config ?? {});
    const writes = asksToTell(schema);
    if (writes) asked.writes.push(textOf(sent));
    else if (schema.includes('"sentences"')) asked.rewrites += 1;
    const answer = writes ? toldAs(...versions) : {};
    await answerWith(route, [{ type: 'text', text: JSON.stringify(answer) }]);
  });
  return asked;
}

/** The side panel beside a posting, filled, at the card for its question about taking the lead. */
async function atTheLead(
  context: BrowserContext,
  extensionId: string,
  [site, question]: readonly [StandIn, string],
  versions: string[],
) {
  // Before the form is read, as that's when its answer is written.
  const asked = await serveAnthropic(context, versions);
  const { panel, job } = await panelBeside(context, extensionId, site);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const card = cardIn(panel);
  await skipTo(panel, question);
  return { panel, job, asked, card, box: card.getByRole('textbox', { name: question }) };
}

/** The answers the tracker's records hold, every application's. */
async function answersKept(page: Page) {
  const ids = (await readStore(page, 'fillfree', 'records')) as string[];
  const records = await Promise.all(ids.map((id) => readStore(page, 'fillfree', 'records', id)));
  return (records as { answers: { question: string; answer: string }[] }[]).flatMap(
    ({ answers }) => answers,
  );
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('opens the same question differently at another application, from what the first was sent', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  await putRecord(page, 'fillfree', 'bank', STORY);

  // One application: the draft from their story, filled in as written, kept in its record.
  const first = await atTheLead(context, extensionId, [GREENHOUSE_STORIES, LED], [FIRST]);
  await expect(first.box).toHaveValue(FIRST);
  await first.card.getByRole('button', { name: 'Fill it in' }).click();
  await expect(first.card.getByRole('heading', { name: LED })).toHaveCount(0);
  await expect.poll(() => answersKept(page)).toContainEqual({ question: LED, answer: FIRST });
  await first.panel.close();
  await first.job.close();

  // Another, asking about taking the lead in other words: their AI opens two of its three the same
  // way, and the card has the one that opens otherwise, in the one request.
  const second = await atTheLead(
    context,
    extensionId,
    [GREENHOUSE_LEAD, CHARGE],
    [SAME, SAME_AGAIN, OTHERWISE],
  );
  await expect(second.box).toHaveValue(OTHERWISE);
  expect(second.asked.writes).toHaveLength(1);
  expect(second.asked.rewrites).toBe(0);
  // What the first was sent never reaches their AI: code tells the two apart.
  expect(second.asked.writes[0]).not.toContain(FIRST);
  await second.card.getByRole('button', { name: 'Fill it in' }).click();
  await expect
    .poll(() => answersKept(page))
    .toContainEqual({ question: CHARGE, answer: OTHERWISE });
});
