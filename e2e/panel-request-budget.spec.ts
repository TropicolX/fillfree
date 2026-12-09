import type { BrowserContext, Locator, Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume, putSetting } from './onboarding-steps';
import {
  applicationsWorkedOn,
  cardIn,
  GREENHOUSE_LEAD,
  GREENHOUSE_STORY,
  panelBeside,
  runStatus,
  skipCard,
  type StandIn,
} from './sites';

/*
 * The request budget, end to end (SPEC 4.14: "Reading a new story and finding its gaps is one
 * request, writing is one, and reusing an entry is one"). A story told at one of the Greenhouse
 * stand-in's postings, then reused at another that asks about taking the lead in other words, with
 * an Anthropic key's stand-in as their AI counting what it's asked. Nothing reaches a real AI.
 */

const LED = 'Tell us about a time you took the lead on a crossing.';
const CHARGE = 'Tell us about a time you took charge of a crew.';
/** Told with no "I", no ending and no number, as the story card's own test tells it. */
const TOLD = 'The crew was short on the night run and the skipper was stuck';
const PART = 'I ran the handover';
/** What their AI hears in it. */
const HEARD = ['crew short on the night run', 'ran the handover'];
const WRITTEN =
  'When the crew was short on the night run, I ran the handover, and we sailed on time.';
/** The answer written from the same story at the other posting, opening otherwise. */
const AGAIN = 'I ran the handover the night the crew was short, and we sailed on time.';

/**
 * Their Anthropic key's stand-in as a side panel asks it, `written` being each answer it writes.
 * Gives back what each request asked for, in turn, by the shape of answer it wanted: "facts" heard
 * in a story, "parts" of an answer, and any other by its shape.
 */
async function serveAnthropic(panel: Page, written: string) {
  const asked: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const shape = JSON.stringify(sent.output_config ?? {});
    const kind = shape.includes('"facts"') ? 'facts' : shape.includes('"parts"') ? 'parts' : shape;
    asked.push(kind);
    const answer =
      kind === 'facts' ? { facts: HEARD } : kind === 'parts' ? { parts: [written] } : {};
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return asked;
}

/** The side panel beside a posting, filled, at the card for `question`. */
async function atTheCard(
  context: BrowserContext,
  extensionId: string,
  site: StandIn,
  question: string,
  written: string,
) {
  const { panel, job } = await panelBeside(context, extensionId, site);
  const asked = await serveAnthropic(panel, written);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  const heading = cardIn(panel).getByRole('heading');
  while ((await heading.textContent()) !== question) await skipCard(panel);
  return { panel, job, asked, card: cardIn(panel) };
}

/** Tells the story card the story, typed, from its spark to the facts their AI heard. */
async function tell(card: Locator) {
  await card.getByRole('button', { name: 'Someone was stuck and you stepped in' }).click();
  await card.getByRole('button', { name: 'Parcel' }).click();
  await card.getByLabel('Tell me what happened, like you’d tell a friend.').fill(TOLD);
  await card.getByRole('button', { name: 'Next' }).click();
  await card.getByRole('textbox', { name: 'What was your part?' }).fill(PART);
  await card.getByRole('button', { name: 'Next' }).click();
  await card.getByRole('button', { name: 'Shipped on time' }).click();
  await expect(card.getByText('Step 5 of 5: the facts')).toBeVisible();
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
  // Past the first three cards that show two versions to pick from (DESIGN 6): each draft is one.
  await putSetting(page, 'twoVersionsShown', 3);

  // One application: a new story, heard for its facts and gaps, then its question's answer
  // written from it.
  const first = await atTheCard(context, extensionId, GREENHOUSE_STORY, LED, WRITTEN);
  await tell(first.card);
  await first.card.getByRole('button', { name: 'These are right' }).click();
  await expect(first.card.getByRole('textbox', { name: LED })).toHaveValue(WRITTEN);
  expect(first.asked).toEqual(['facts', 'parts']);
  await first.panel.close();
  await first.job.close();

  // Another, asking about taking the lead in other words: the story is reused, written once.
  const second = await atTheCard(context, extensionId, GREENHOUSE_LEAD, CHARGE, AGAIN);
  await expect(second.card.getByRole('textbox', { name: CHARGE })).toHaveValue(AGAIN);
  expect(second.asked).toEqual(['parts']);

  // Each request in the usage log under its own application, the one worked on last first.
  await expect(await applicationsWorkedOn(page, extensionId)).toHaveText([
    /1 request$/,
    /2 requests$/,
  ]);
});
