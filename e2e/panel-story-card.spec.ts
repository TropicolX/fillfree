import type { BrowserContext, Locator, Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume, storedSetting } from './onboarding-steps';
import { cardIn, GREENHOUSE_STORY, panelBeside, runStatus, skipTo } from './sites';
import { hears, speechStandIn } from './speech-stand-in';
import { asksToTell, toldAs } from './told';

/*
 * The story card, end to end (SPEC 4.14's capture cards: "The story card, for 'a time when'"),
 * beside the Greenhouse stand-in's posting that asks about a time. The story is told by talking,
 * to the speech stand-in, and their AI is an Anthropic key's stand-in that hears its facts and
 * writes its answer. Nothing reaches a real AI.
 */

const LED = 'Tell us about a time you took the lead on a crossing.';
/** Told with no "I", no ending and no number: three pieces missing. */
const TOLD = 'The crew was short on the night run and the skipper was stuck';
const PART = 'I ran the handover';
/** What their AI hears in it: the last is more than the story says, for them to take out. */
const HEARD = ['crew short on the night run', 'ran the handover', 'saved the crossing'];
const WRITTEN =
  'When the crew was short on the night run, I ran the handover, and we sailed on time.';
/** ... where it ended late. */
const WRITTEN_LATE =
  'When the crew was short on the night run, I ran the handover. It was late, but better for it.';

/**
 * Their Anthropic key's stand-in as the side panel asks it: the facts it hears in a story, and
 * the answer it writes from one, `written`. Gives back the body of each request to write an answer, and of
 * each to hear a story.
 */
async function serveAnthropic(panel: Page, written: string) {
  const writings: string[] = [];
  const hearings: string[] = [];
  await panel.route('https://api.anthropic.com/**', async (route: Route) => {
    const body = JSON.stringify(route.request().postDataJSON());
    const format = JSON.stringify(
      (route.request().postDataJSON() as { output_config?: unknown }).output_config ?? {},
    );
    if (asksToTell(format)) writings.push(body);
    if (format.includes('"facts"')) hearings.push(body);
    const answer = format.includes('"facts"')
      ? { facts: HEARD }
      : asksToTell(format)
        ? toldAs(written)
        : {};
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return { writings, hearings };
}

/**
 * The side panel beside the posting, with Alex Rivera's resume and their AI, at the story card;
 * `before` is what they do in fillfree's own pages first.
 */
async function atTheStoryCard(
  context: BrowserContext,
  page: Page,
  extensionId: string,
  {
    before = () => Promise.resolve(),
    written = WRITTEN,
  }: { before?: () => Promise<void>; written?: string } = {},
) {
  await speechStandIn(context);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  await before();
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE_STORY);
  const asked = await serveAnthropic(panel, written);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await skipTo(panel, LED);
  return { panel, job, ...asked, card: cardIn(panel) };
}

test.use({ grantedSites: [API_SITES.anthropic] });

/**
 * Waits for the facts their AI heard. The step shows "Reading your story back…" until then, and
 * the facts come in above Skip, moving it: a press aimed at it while they come is lost.
 */
async function factsHeard(card: Locator): Promise<void> {
  await expect(card.getByRole('list', { name: 'What I heard' })).toBeVisible();
}

/** Tells the card the story, from its spark to the end of its gaps. */
async function tell(panel: Page) {
  const card = cardIn(panel);
  await card.getByRole('button', { name: 'Someone was stuck and you stepped in' }).click();
  await card.getByRole('button', { name: 'Parcel' }).click();
  await card.getByRole('button', { name: 'Say it' }).click();
  await hears(panel, TOLD);
  await card.getByRole('button', { name: 'Stop' }).click();
  await card.getByRole('button', { name: 'Next' }).click();
  await card.getByRole('textbox', { name: 'What was your part?' }).fill(PART);
  await card.getByRole('button', { name: 'Next' }).click();
  await card.getByRole('button', { name: 'Shipped on time' }).click();
}

test('tells a story on the story card, checks its facts, and fills in its question with the answer written from it', async ({
  context,
  page,
  extensionId,
}) => {
  const { panel, job, writings, hearings, card } = await atTheStoryCard(
    context,
    page,
    extensionId,
    { written: WRITTEN_LATE },
  );

  // Sparks for taking the lead, never the question again, and the places from the resume: each
  // with the number that picks it.
  await expect(
    card.getByRole('group', { name: 'Which comes to mind?' }).getByRole('button'),
  ).toHaveText([
    '1You took charge when no one else did',
    '2You got people behind a plan',
    '3Someone was stuck and you stepped in',
    '4Something else',
  ]);
  await card.getByRole('button', { name: 'Someone was stuck and you stepped in' }).click();
  await expect(card.getByRole('group', { name: 'Where was it?' }).getByRole('button')).toHaveText([
    '1Parcel',
    '2Tessel',
    '3School',
    '4Volunteering',
    '5A side project',
    '6Outside work',
  ]);
  await card.getByRole('button', { name: 'Parcel' }).click();

  // Told by talking, with no part, no ending and no number in it.
  await card.getByRole('button', { name: 'Say it' }).click();
  await hears(panel, TOLD);
  await expect(card.getByLabel('Tell me what happened, like you’d tell a friend.')).toHaveValue(
    TOLD,
  );
  await card.getByRole('button', { name: 'Stop' }).click();
  await card.getByRole('button', { name: 'Next' }).click();

  // Two follow-ups, and no more: their part, then how it ended. The number isn't asked.
  await card.getByRole('textbox', { name: 'What was your part?' }).fill(PART);
  await card.getByRole('button', { name: 'Next' }).click();
  await expect(card.getByText('How did it end?')).toBeVisible();
  await card.getByRole('button', { name: 'Shipped on time' }).click();
  await expect(card.getByText('Step 6 of 6', { exact: true })).toBeVisible();
  await expect(card.getByText('Roughly how much?')).toHaveCount(0);

  // What their AI heard, with the one it added taken out.
  await card.getByRole('button', { name: 'Remove saved the crossing' }).click();

  // Back over how it ended, to change it, and on again: what was heard is as they left it, and the
  // story isn't sent to their AI a second time.
  await card.getByRole('button', { name: 'Back' }).click();
  await expect(card.getByRole('button', { name: 'Shipped on time' })).toHaveAttribute(
    'data-picked',
  );
  await card.getByRole('button', { name: 'Late but better' }).click();
  await factsHeard(card);
  await expect(card.getByRole('button', { name: 'Fix ran the handover' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Remove saved the crossing' })).toHaveCount(0);
  expect(hearings).toHaveLength(1);
  await card.getByRole('button', { name: 'These are right' }).click();

  // The payoff: its question's card, with the answer written from the story and named by it.
  const box = card.getByRole('textbox', { name: LED });
  await expect(box).toHaveValue(WRITTEN_LATE);
  await expect(card.getByText('From your story: Crew short on the night run.')).toBeVisible();
  await expect(
    card.getByText('Saved to your stories. It also fits questions about helping someone.'),
  ).toBeVisible();
  // Written from what they kept: the fact taken out never reached their AI.
  expect(writings).toHaveLength(1);
  expect(writings[0]).toContain(TOLD);
  expect(writings[0]).toContain('ran the handover');
  expect(writings[0]).toContain('Late but better');
  expect(writings[0]).not.toContain('Shipped on time');
  expect(writings[0]).not.toContain('saved the crossing');

  await card.getByRole('button', { name: 'Fill it in' }).click();
  await expect(job.getByLabel(LED)).toHaveValue(WRITTEN_LATE);
});

test('keeps none of what their AI heard where the facts are left unchecked, so none reaches the answer', async ({
  context,
  page,
  extensionId,
}) => {
  const { panel, writings, card } = await atTheStoryCard(context, page, extensionId);

  await tell(panel);
  await factsHeard(card);
  await card.getByRole('button', { name: 'Skip' }).click();

  await expect(card.getByRole('textbox', { name: LED })).toHaveValue(WRITTEN);
  expect(writings).toHaveLength(1);
  expect(writings[0]).toContain('ran the handover');
  for (const fact of ['crew short on the night run', 'saved the crossing']) {
    expect(writings[0]).not.toContain(fact);
  }
});

test('writes the answer as they chose in Settings: the spelling they picked, kept close to how they said it', async ({
  context,
  page,
  extensionId,
}) => {
  const before = async () => {
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/applying`);
    const section = page.getByRole('region', { name: 'How fillfree writes as you' });
    // With nothing of theirs to tell it from, spelling waits under "Choose them myself".
    await section.getByRole('button', { name: 'Choose them myself' }).click();
    await section.getByText('American', { exact: true }).click();
    await section.getByText('Keep it close to how I said it', { exact: true }).click();
    // Each is kept as it's made, without waiting on the screen: the test waits for the writes.
    await expect.poll(() => storedSetting(page, 'voiceChosen')).toEqual({ spelling: 'american' });
    await expect.poll(() => storedSetting(page, 'writingPolish')).toBe('close');
    // Kept: a fresh load of settings shows both as theirs.
    await page.reload();
    await expect(section.getByRole('radio', { name: 'American', exact: true })).toBeChecked();
    await expect(section.getByRole('radiogroup', { name: 'Spelling' })).toHaveAccessibleDescription(
      'Your choice.',
    );
    await expect(
      section.getByRole('radio', { name: 'Keep it close to how I said it' }),
    ).toBeChecked();
  };
  const { panel, writings, card } = await atTheStoryCard(context, page, extensionId, { before });

  await tell(panel);
  await factsHeard(card);
  await card.getByRole('button', { name: 'Skip' }).click();
  await expect(card.getByRole('textbox', { name: LED })).toHaveValue(WRITTEN);

  // The one request that wrote it carries both, as Settings has them.
  expect(writings).toHaveLength(1);
  expect(writings[0]).toContain('how they write, from their own writing and their choices');
  expect(writings[0]).toContain('American spelling.');
  expect(writings[0]).toContain('keep it close to how they said it');
  expect(writings[0]).not.toContain('Polish it');
});
