import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { idsOn, QUESTION, setUp, test } from './agent-setup';
import { cardIn, GREENHOUSE, panelBeside, ringed, runStatus, siteSaw, type StandIn } from './sites';

/*
 * The agent hands over what only the person gets past (SPEC 4.9 and 2.4): a bot check, a site
 * that wants an account, an email to verify, and a question it never guesses with no saved
 * answer. From the side panel, with the real extension and driver, and the stand-in for
 * OpenRouter playing the model.
 */

/** A hand-over page, served under the Greenhouse host, where fillfree may work without asking. */
const handover = (file: string, job: number, embeds?: StandIn): StandIn => ({
  origin: GREENHOUSE.origin,
  file: `handovers/${file}.html`,
  address: `${GREENHOUSE.origin}/practice-studio/jobs/${String(job)}`,
  ...(embeds === undefined ? {} : { embeds }),
});

/** Presses "Fill and answer with my AI" and waits for the run to stop, saying why. */
async function applyOn(panel: Page, says: string) {
  await expect(panel.getByRole('button', { name: 'Fill and answer with my AI' })).toBeVisible();
  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();
  await expect(runStatus(panel)).toHaveText(says);
}

const WORK = 'Are you legally authorised to work in the country this job is based in?';
const SPONSORSHIP = 'Will you now or in the future need sponsorship to work there?';

const CHALLENGE: StandIn = {
  origin: 'https://www.google.com',
  file: 'handovers/challenge.html',
  address: 'https://www.google.com/recaptcha/api2/bframe',
};

for (const [name, site, says] of [
  [
    'a bot check drawn over the form',
    handover('bot-check', 4301, CHALLENGE),
    'There’s a check on the page only you can do. Do it, then carry on.',
  ],
  [
    'a site that wants an account first',
    handover('account', 4302),
    'This site wants you to sign in or make an account. That’s yours to do.',
  ],
  [
    'an email to verify first',
    handover('verify', 4303),
    'This site wants you to confirm your email first. Do that, then carry on.',
  ],
] as const) {
  test(`stops for the person at ${name}, before anything is filled or the model asked`, async ({
    context,
    page,
    extensionId,
    openRouter,
  }) => {
    await setUp(page, extensionId);
    const { panel, job } = await panelBeside(context, extensionId, site);

    await applyOn(panel, says);

    // Nothing filled on the page, and the model never asked.
    expect(openRouter.seen.agentRequests).toHaveLength(0);
    const typed = await job
      .locator('input:not([type=hidden])')
      .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
    expect(typed.every((value) => value === '')).toBe(true);
  });
}

test('hands an application over at its submit where a question it never guesses has no saved answer', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  // No board says where the job is, so the saved answers don't say whether the person may work
  // there: the question is theirs (SPEC 2.4).
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  const { why, submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'click', id: submit },
  );

  // Both questions it never guesses, as with nothing saying where the job is, sponsorship there
  // is theirs too: the line counts them, and the panel asks each on its own card.
  await applyOn(panel, 'It needs you for 2 questions.');
  await expect(cardIn(panel).getByRole('heading')).toHaveText(WORK);
  // Ringed on the page while the stop stands, as nothing else is: no "Fill it" ran.
  await expect.poll(() => ringed(job)).toBe(true);
  // Skipped, both are the page's: the card to go on names them in the form's words, each with
  // "Show me" under its words.
  await cardIn(panel).getByRole('button', { name: 'Skip' }).click();
  await expect(cardIn(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
  await cardIn(panel).getByRole('button', { name: 'Skip' }).click();
  await expect(runStatus(panel)).toHaveText('It needs you for 2 questions on the page.');
  await expect(cardIn(panel).getByRole('listitem')).toHaveCount(2);
  await expect(cardIn(panel).getByRole('listitem')).toContainText([
    '“Are you legally authorised to work in the country this job is based in?”',
    '“Will you now or in the future need sponsorship to work there?”',
  ]);
  // "Show me" brings the second to the middle of the page's window.
  const sponsorship = job.getByLabel(SPONSORSHIP);
  const offMiddle = async () => {
    const box = await sponsorship.boundingBox();
    const height = job.viewportSize()?.height ?? 0;
    return box === null ? Infinity : Math.abs(box.y + box.height / 2 - height / 2);
  };
  await job.evaluate(() => {
    window.scrollTo(0, 0);
  });
  expect(await offMiddle()).toBeGreaterThan(100);
  await cardIn(panel).getByRole('button', { name: 'Show me' }).nth(1).click();
  await expect.poll(offMiddle).toBeLessThan(30);

  // Everything else went in first; nothing was sent.
  await expect(job.getByLabel(QUESTION)).toHaveValue('The harbour at first light.');
  expect((await siteSaw(job)).submissions).toBe(0);
  expect(openRouter.seen.agentRequests).toHaveLength(2);

  // Back to the form as the run left it, looked at again once it was over: what the run put in
  // counted as filled, and what's left for the person ringed, as after a fill.
  await panel.getByRole('button', { name: 'Back to the form' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 12 of 16 fields. 4 left for you.');
  await expect.poll(() => ringed(job)).toBe(true);
});

test('asks the questions it stopped for at the submit on the panel’s own cards, then goes on to the submit', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  const { why, submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'click', id: submit },
    // Carried on with both answered: to the submit again, where it stops for the person.
    { action: 'click', id: submit },
  );

  await applyOn(panel, 'It needs you for 2 questions.');
  // A list the page keeps shut is read there at a press, as after a fill, then each choice is a
  // button, and the one pressed goes into the page.
  await expect(cardIn(panel).getByRole('heading')).toHaveText(WORK);
  await cardIn(panel).getByRole('button', { name: 'Show its choices' }).click();
  await cardIn(panel).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect.poll(async () => (await siteSaw(job)).state['question_4102']).toBe('Yes');
  // The next comes with its choices read.
  await expect(cardIn(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
  await cardIn(panel).getByRole('button', { name: 'No', exact: true }).click();
  await expect.poll(async () => (await siteSaw(job)).state['question_4103']).toBe('No');

  await expect(runStatus(panel)).toHaveText('Your answers are in.');
  await expect(cardIn(panel).getByText('Go on with the application?')).toBeVisible();
  await cardIn(panel).getByRole('button', { name: 'Carry on' }).click();
  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
  expect((await siteSaw(job)).submissions).toBe(0);
});

test('counts what the run put in on the form’s view, with an answer given at its stop', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  const { why, submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'click', id: submit },
  );

  await applyOn(panel, 'It needs you for 2 questions.');
  await cardIn(panel).getByRole('button', { name: 'Show its choices' }).click();
  await cardIn(panel).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(cardIn(panel).getByRole('heading')).toHaveText(SPONSORSHIP);

  // Back to the form before the other: what the run put in and the answer, counted together.
  await panel.getByRole('button', { name: 'Back to the form' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 13 of 16 fields. 3 left for you.');
  expect((await siteSaw(job)).submissions).toBe(0);
});
