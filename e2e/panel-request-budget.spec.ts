import type { BrowserContext, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { answerWith, connectAnthropic } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import {
  applicationsWorkedOn,
  cardIn,
  GREENHOUSE_LEAD,
  GREENHOUSE_STORY,
  panelBeside,
  runStatus,
  skipTo,
  type StandIn,
} from './sites';
import { asksWhatToTap, TAPPED_TOLD, tapStory } from './three-taps';
import { asksToTell, toldAs } from './told';

/*
 * The request budget, end to end (SPEC 4.14): what could be tapped is one, writing is one, and
 * reusing an entry is one. A story told at one of the Greenhouse stand-in's postings, then reused at
 * another that asks about taking the lead in other words, with an Anthropic key's stand-in as their
 * AI counting what it's asked. Nothing reaches a real AI.
 */

const LED = 'Tell us about a time you took the lead on a crossing.';
const CHARGE = 'Tell us about a time you took charge of a crew.';
/** The answer written from the same story at the other posting, opening otherwise. */
const AGAIN =
  'I asked the people it affected what they’d want, as nobody at Parcel checked how things looked once they were built. I wrote it down. It worked, and it’s been done like that since.';

/**
 * Their Anthropic key's stand-in as a side panel asks it, `written` being each answer it writes.
 * Gives back what each request asked for, in turn: what could be "tapped", an answer "told" from a
 * story, and any other by the shape of answer it wanted.
 */
async function serveAnthropic(context: BrowserContext, written: string) {
  const asked: string[] = [];
  await context.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const shape = JSON.stringify(sent.output_config ?? {});
    asked.push(asksToTell(shape) ? 'told' : asksWhatToTap(shape) ? 'tapped' : shape);
    const answer = asksToTell(shape) ? toldAs(written) : {};
    await answerWith(route, [{ type: 'text', text: JSON.stringify(answer) }]);
  });
  return asked;
}

/**
 * The side panel beside a posting, filled, at the card for `question`. What's asked as the form is
 * read, before anything's pressed there, is `atOnce`.
 */
async function atTheCard(
  context: BrowserContext,
  extensionId: string,
  site: StandIn,
  question: string,
  written: string,
  atOnce: readonly string[],
) {
  const asked = await serveAnthropic(context, written);
  const { panel, job } = await panelBeside(context, extensionId, site);
  await expect.poll(() => asked).toEqual(atOnce);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await skipTo(panel, question);
  return { panel, job, asked, card: cardIn(panel) };
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('takes two requests for a new story and one to reuse it, each logged against its application', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);

  // One application: a new story, and its question's answer written from it.
  const first = await atTheCard(context, extensionId, GREENHOUSE_STORY, LED, TAPPED_TOLD, [
    'tapped',
  ]);
  await tapStory(first.card);
  await expect(first.card.getByRole('textbox', { name: LED })).toHaveValue(TAPPED_TOLD);
  expect(first.asked).toEqual(['tapped', 'told']);
  await first.panel.close();
  await first.job.close();

  // Another, asking about taking the lead in other words: the story is reused, written once, as the
  // form is read, so its answer is there as its card comes.
  const second = await atTheCard(context, extensionId, GREENHOUSE_LEAD, CHARGE, AGAIN, ['told']);
  await expect(second.card.getByRole('textbox', { name: CHARGE })).toHaveValue(AGAIN);
  expect(second.asked).toEqual(['told']);

  // Each request in the usage log under its own application, the one worked on last first.
  await expect(await applicationsWorkedOn(page, extensionId)).toHaveText([
    /1 request$/,
    /2 requests$/,
  ]);
});
