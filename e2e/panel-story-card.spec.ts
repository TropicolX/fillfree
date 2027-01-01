import type { BrowserContext, Page, Route } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { connectAnthropic, message } from './anthropic-stand-in';
import { expect, test } from './fixtures';
import { giveResume, storedSetting } from './onboarding-steps';
import { cardIn, GREENHOUSE_STORY, panelBeside, runStatus, skipTo } from './sites';
import { hears, speechStandIn } from './speech-stand-in';
import { asksWhatToTap, SUGGESTED, TAPPED_TOLD, TAPS } from './three-taps';
import { asksToTell, toldAs } from './told';

/*
 * The card that asks for a story in three taps, end to end (SPEC 4.14, "Taps first, and the answer
 * straight after"), beside the Greenhouse stand-in's posting that asks about a time. Their AI is an
 * Anthropic key's stand-in that writes the answer, and what's said aloud goes to the speech
 * stand-in. Nothing reaches a real AI.
 */

const LED = 'Tell us about a time you took the lead on a crossing.';
/** A whole story, told in one go. */
const SAID =
  'The crew was short on the night run, so I ran the handover myself. In the end we sailed on time.';
const SAID_TOLD =
  'The crew was short on the night run, so I ran the handover myself. I was worried we’d be late. In the end we sailed on time.';

/**
 * Their Anthropic key's stand-in as the side panel asks it, which writes `told` from a story, and
 * suggests `suggests` to tap, or nothing it can use. Gives back the body of each request made of it:
 * `asked` for an answer, and `sought` for what to tap.
 */
async function serveAnthropic(context: BrowserContext, told: string, suggests: unknown) {
  const asked: string[] = [];
  const sought: string[] = [];
  await context.route('https://api.anthropic.com/**', async (route: Route) => {
    const sent = route.request().postDataJSON() as { output_config?: unknown };
    const shape = JSON.stringify(sent.output_config ?? {});
    const isSought = asksWhatToTap(shape);
    (isSought ? sought : asked).push(JSON.stringify(sent));
    const answer = isSought ? suggests : asksToTell(shape) ? toldAs(told) : {};
    await route.fulfill({ json: message([{ type: 'text', text: JSON.stringify(answer) }]) });
  });
  return { asked, sought };
}

/**
 * The side panel beside the posting, with Alex Rivera's resume and their AI, at the card, where
 * their AI writes `told`; `before` is what they do in fillfree's own pages first, and `suggests`
 * what their AI says could be tapped.
 */
async function atTheCard(
  context: BrowserContext,
  page: Page,
  extensionId: string,
  told: string,
  {
    before = () => Promise.resolve(),
    suggests = {},
  }: { before?: () => Promise<void>; suggests?: unknown } = {},
) {
  await speechStandIn(context);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await connectAnthropic(page, extensionId);
  await before();
  // Before the panel's open, as it asks what could be tapped once it has read the form.
  const requests = await serveAnthropic(context, told, suggests);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE_STORY);
  await expect.poll(() => requests.sought).toHaveLength(1);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await skipTo(panel, LED);
  return { panel, job, ...requests, card: cardIn(panel) };
}

test.use({ grantedSites: [API_SITES.anthropic] });

test('asks for a story in three taps, and fills in its question with the answer written from it', async ({
  context,
  page,
  extensionId,
}) => {
  const { job, asked, card } = await atTheCard(context, page, extensionId, TAPPED_TOLD);

  // What a designer could have taken the lead on, at the job their resume has them in.
  await expect(card.getByText('1 of 3', { exact: true })).toBeVisible();
  await expect(card.getByText('At Parcel', { exact: true })).toBeVisible();
  await expect(
    card.getByRole('group', { name: 'What was it about?' }).getByRole('button'),
  ).toHaveText([
    'Everybody was using slightly different buttons and it looked a mess',
    'Nobody was asking the people who used it what they thought',
    'We kept having the same conversation as nobody wrote down what we’d decided',
    TAPS.about,
    'Something else',
  ]);
  await card.getByRole('button', { name: TAPS.about, exact: true }).click();
  await card.getByRole('button', { name: 'I said I’d have a go' }).click();

  // Back a step, to say something else of it.
  await expect(card.getByText('3 of 3', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'I said I’d have a go' }).click();
  await card.getByRole('button', { name: TAPS.did, exact: true }).click();
  await expect(
    card.getByRole('list', { name: 'Your story so far' }).getByRole('listitem'),
  ).toContainText([TAPS.about, TAPS.did]);
  expect(asked).toEqual([]);
  await card.getByRole('button', { name: TAPS.ended, exact: true }).click();

  // Its question's card, with the answer written from what they tapped, in one request.
  await expect(card.getByRole('textbox', { name: LED })).toHaveValue(TAPPED_TOLD);
  await expect(card.getByText(`From your story: ${TAPS.about}`)).toBeVisible();
  expect(asked).toHaveLength(1);
  for (const tapped of Object.values(TAPS)) expect(asked[0]).toContain(tapped);
  expect(asked[0]).not.toContain('I said I’d have a go');

  await card.getByRole('button', { name: 'Fill it in' }).click();
  await expect(job.getByLabel(LED)).toHaveValue(TAPPED_TOLD);
});

test('offers what their AI suggests for their job among the first four, and what goes with the one they tap', async ({
  context,
  page,
  extensionId,
}) => {
  const [screen, support] = SUGGESTED.moments;
  const told =
    'Two teams were drawing the same screen and neither knew. I took the parts people liked and drew one version, because I didn’t want to pick a side. We built one version and both teams used it.';
  const { asked, sought, card } = await atTheCard(context, page, extensionId, told, {
    suggests: SUGGESTED,
  });

  // Asked for with the job and their resume, and nothing to reach them by.
  expect(sought[0]).toContain(LED);
  expect(sought[0]).toContain('Senior Product Designer at Parcel');
  expect(sought[0]).toContain('Harbour Pilot, at Practice Studio');
  expect(sought[0]).not.toMatch(/Rivera|@/u);

  await expect(
    card.getByRole('group', { name: 'What was it about?' }).getByRole('button'),
  ).toHaveText([
    screen.moment,
    support.moment,
    'Everybody was using slightly different buttons and it looked a mess',
    'Nobody was asking the people who used it what they thought',
    'Something else',
  ]);
  await card.getByRole('button', { name: screen.moment }).click();
  await expect(
    card.getByRole('group', { name: 'What did you do?' }).getByRole('button'),
  ).toHaveText([...screen.did, 'Something else']);
  await card.getByRole('button', { name: screen.did[2] }).click();
  await card.getByRole('button', { name: screen.ended[0] }).click();

  // Only what they tapped goes on to be told.
  await expect(card.getByRole('textbox', { name: LED })).toHaveValue(told);
  expect(asked).toHaveLength(1);
  for (const tapped of [screen.moment, screen.did[2], screen.ended[0]])
    expect(asked[0]).toContain(tapped);
  for (const not of [support.moment, screen.did[0], screen.ended[1]])
    expect(asked[0]).not.toContain(not);
  // And once only, as the form was read.
  expect(sought).toHaveLength(1);
});

test('asks nothing more of somebody who says the whole story aloud at the first step', async ({
  context,
  page,
  extensionId,
}) => {
  const { panel, asked, card } = await atTheCard(context, page, extensionId, SAID_TOLD);

  await card.getByRole('button', { name: 'Say it' }).click();
  await hears(panel, SAID);
  await expect(card.getByRole('textbox')).toHaveValue(SAID);
  await card.getByRole('button', { name: 'Stop' }).click();
  await card.getByRole('button', { name: 'Next' }).click();

  await expect(card.getByRole('textbox', { name: LED })).toHaveValue(SAID_TOLD);
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain(SAID);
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
  const { asked, card } = await atTheCard(context, page, extensionId, SAID_TOLD, { before });

  // In their own words, as a tap has no way of saying it to keep to.
  await card.getByRole('textbox').fill(SAID);
  await card.getByRole('button', { name: 'Next' }).click();
  await expect(card.getByRole('textbox', { name: LED })).toHaveValue(SAID_TOLD);

  // The one request that wrote it carries both, as Settings has them.
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain('how they write, from their own writing and their choices');
  expect(asked[0]).toContain('American spelling.');
  expect(asked[0]).toContain('keep it close to how they said it');
  expect(asked[0]).not.toContain('Polish it');
});
