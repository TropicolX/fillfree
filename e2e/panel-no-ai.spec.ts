import type { BrowserContext, Page } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { expect, test } from './fixtures';
import { noBuiltInModel, watchAi } from './no-ai';
import { giveResume } from './onboarding-steps';
import { readStore } from './storage';
import {
  cardIn,
  GREENHOUSE,
  GREENHOUSE_STORY,
  panelBeside,
  runStatus,
  siteSaw,
  skipTo,
  type StandIn,
} from './sites';
import { TAPS, tapStory } from './three-taps';

/*
 * The side panel with AI turned off, end to end (SPEC 4.14's "Without AI"): no AI connected, and
 * no model in the browser. A why card's taps made a sentence in code, a story told in three
 * taps, and an answer reused at another posting, with every AI's address watched: none is asked.
 * The answer's bank entry names both applications it went into (SPEC 4.14).
 */

const WHY = 'What draws you to working on the water?';
const LED = 'Tell us about a time you took the lead on a crossing.';

/** The answers kept for next time, each by its question and words. */
async function answersKept(page: Page) {
  const ids = (await readStore(page, 'fillfree', 'bank')) as string[];
  const entries = await Promise.all(ids.map((id) => readStore(page, 'fillfree', 'bank', id)));
  return (entries as { shelf: string; question?: string; words: string }[])
    .filter(({ shelf }) => shelf === 'answers')
    .map(({ question, words }) => ({ question, words }));
}

/** The addresses of the applications the answer kept for `question` names as using it. */
async function usedAt(page: Page, question: string) {
  const ids = (await readStore(page, 'fillfree', 'bank')) as string[];
  const entries = (await Promise.all(ids.map((id) => readStore(page, 'fillfree', 'bank', id)))) as {
    shelf: string;
    question?: string;
    uses: { applicationId: string }[];
  }[];
  const kept = entries.find((entry) => entry.shelf === 'answers' && entry.question === question);
  const records = await Promise.all(
    (kept?.uses ?? []).map(({ applicationId }) =>
      readStore(page, 'fillfree', 'records', applicationId),
    ),
  );
  return (records as { address: string }[]).map(({ address }) => address);
}

/** The side panel beside a posting, filled, at the card for `question`. */
async function atTheCard(
  context: BrowserContext,
  extensionId: string,
  site: StandIn,
  question: string,
) {
  const { panel, job } = await panelBeside(context, extensionId, site);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await skipTo(panel, question);
  return { panel, job, card: cardIn(panel) };
}

// Every AI's address the browser may reach, so a request made would be seen, not refused.
test.use({ grantedSites: Object.values(API_SITES) });

test('with AI turned off, a why card’s taps make a sentence, three taps tell a story, and an answer is reused, asking no AI', async ({
  context,
  page,
  extensionId,
}) => {
  await noBuiltInModel(context);
  const asked = await watchAi(context);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');

  // One posting: the why card, its taps made a sentence by code, and kept as the answer.
  const first = await atTheCard(context, extensionId, GREENHOUSE, WHY);
  await first.card.getByRole('button', { name: 'The people' }).click();
  await first.card.getByRole('button', { name: 'Write it' }).click();
  const written = 'What draws me here is the people.';
  await expect(first.card.getByRole('textbox', { name: 'The answer' })).toHaveValue(written);
  await first.card.getByRole('button', { name: 'Use this' }).click();
  await expect(first.job.getByLabel(WHY)).toHaveValue(written);
  // Kept for next time before the panel shuts, as the next posting's look reads it.
  await expect.poll(() => answersKept(page)).toContainEqual({ question: WHY, words: written });
  await first.panel.close();
  await first.job.close();

  // Another posting: the question the first asked too, put in by "Fill it" with what was answered
  // there; then a story told in three taps, and its question's card offering it as they
  // tapped it.
  const second = await atTheCard(context, extensionId, GREENHOUSE_STORY, LED);
  await expect(second.job.getByLabel(WHY)).toHaveValue(written);
  const { card } = second;
  await expect(card.getByText('Three taps, and there’s your answer.')).toBeVisible();
  await tapStory(card);
  // What they tapped, as sentences.
  const told = `${TAPS.about}. ${TAPS.did}. ${TAPS.ended}.`;
  await expect(card.getByRole('textbox', { name: LED })).toHaveValue(told);
  await card.getByRole('button', { name: 'Fill it in' }).click();
  await expect(second.job.getByLabel(LED)).toHaveValue(told);

  expect((await siteSaw(second.job)).submissions).toBe(0);
  expect(asked).toEqual([]);
  // The answer kept names each application it went into, the first one and the one it was
  // reused at.
  await expect
    .poll(() => usedAt(page, WHY))
    .toEqual([GREENHOUSE.address, GREENHOUSE_STORY.address]);
});
