import type { BrowserContext, Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume, putSetting } from './onboarding-steps';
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

/*
 * Openings that vary across applications, end to end (SPEC 4.14: "the same question across
 * applications opens differently"). Two of the Greenhouse stand-in's postings ask about taking the
 * lead, each in its own words, and a story of theirs answers both, with an Anthropic key's
 * stand-in as their AI writing a draft that opens the same way at each. Nothing reaches a real AI.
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
const FIRST = 'I took the night crossing when the skipper was ill.';
/** The draft at the second, opening as the first did, and its first sentence rewritten. */
const SAME = 'I took the night crossing when the skipper was ill. Everyone got home.';
const REWRITTEN = 'When the skipper was ill, I took the night crossing.';

/** Every piece of text in a request, a line each. */
const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'object' && value !== null
      ? Object.values(value).map(textOf).join('\n')
      : '';

/**
 * Their Anthropic key's stand-in as a side panel asks it: each request to write an answer gets the
 * next of `drafts`, and each to rewrite its sentences the next of `rewrites`. Gives back each
 * such request's text, in turn.
 */
async function serveAnthropic(panel: Page, drafts: string[], rewrites: string[][]) {
  const asked: { writes: string[]; rewrites: string[] } = { writes: [], rewrites: [] };
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const shape = JSON.stringify(sent.output_config ?? {});
    let answer = {};
    if (shape.includes('"parts"')) {
      asked.writes.push(textOf(sent));
      answer = { parts: [drafts.shift() ?? ''] };
    } else if (shape.includes('"sentences"')) {
      asked.rewrites.push(textOf(sent));
      answer = { sentences: rewrites.shift() ?? [] };
    }
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return asked;
}

/** The side panel beside a posting, filled, at the card for its question about taking the lead. */
async function atTheLead(
  context: BrowserContext,
  extensionId: string,
  [site, question]: readonly [StandIn, string],
  drafts: string[],
  rewrites: string[][] = [],
) {
  const { panel, job } = await panelBeside(context, extensionId, site);
  const asked = await serveAnthropic(panel, drafts, rewrites);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const card = cardIn(panel);
  const heading = card.getByRole('heading');
  while ((await heading.textContent()) !== question) await skipCard(panel);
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
  // Past the first three cards that show two versions to pick from (DESIGN 6): each draft is one.
  await putSetting(page, 'twoVersionsShown', 3);

  // One application: the draft from their story, filled in as written, kept in its record.
  const first = await atTheLead(context, extensionId, [GREENHOUSE_STORIES, LED], [FIRST]);
  await expect(first.box).toHaveValue(FIRST);
  expect(first.asked.rewrites).toHaveLength(0);
  await first.card.getByRole('button', { name: 'Fill it in' }).click();
  await expect(first.card.getByRole('heading', { name: LED })).toHaveCount(0);
  await expect.poll(() => answersKept(page)).toContainEqual({ question: LED, answer: FIRST });
  await first.panel.close();
  await first.job.close();

  // Another, asking about taking the lead in other words: their AI opens its draft the same way,
  // and the card has its first sentence rewritten, the rest as written.
  const second = await atTheLead(
    context,
    extensionId,
    [GREENHOUSE_LEAD, CHARGE],
    [SAME],
    [[REWRITTEN]],
  );
  await expect(second.box).toHaveValue(`${REWRITTEN} Everyone got home.`);
  expect(second.asked.writes).toHaveLength(1);
  expect(second.asked.rewrites).toHaveLength(1);
  // What the first was sent never reaches their AI: the rewrite sees the draft's own first words.
  expect(second.asked.writes[0]).not.toContain(FIRST);
  expect(second.asked.rewrites[0]).toContain('begin it differently, not with "I took the night"');
  await second.card.getByRole('button', { name: 'Fill it in' }).click();
  await expect
    .poll(() => answersKept(page))
    .toContainEqual({ question: CHARGE, answer: `${REWRITTEN} Everyone got home.` });
});
