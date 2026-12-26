import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures';
import { idsOn, QUESTION, setUp, test } from './agent-setup';
import {
  answerBoards,
  cardIn,
  GREENHOUSE,
  panelBeside,
  ringed,
  runStatus,
  siteSaw,
  type StandIn,
} from './sites';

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

/** How far an element's middle is from the middle of the page's window, in pixels. */
async function offMiddle(job: Page, element: Locator) {
  const box = await element.boundingBox();
  const height = job.viewportSize()?.height ?? 0;
  return box === null ? Infinity : Math.abs(box.y + box.height / 2 - height / 2);
}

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
  // Skipped, both, the form is done: ready for them to submit, with what they left said, and the
  // submit brought into the page's window. Nothing asks whether to go on.
  const submitButton = job.getByRole('button', { name: 'Submit application' });
  await cardIn(panel).getByRole('button', { name: 'Skip' }).click();
  await expect(cardIn(panel).getByRole('heading')).toHaveText(SPONSORSHIP);
  await job.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await expect(submitButton).not.toBeInViewport();
  await cardIn(panel).getByRole('button', { name: 'Skip' }).click();
  await expect(runStatus(panel)).toHaveText(
    'Ready to submit. You left 2 questions empty. Check the form, then submit it yourself.',
  );
  await expect(cardIn(panel)).toHaveCount(0);
  await expect(submitButton).toBeInViewport({ ratio: 1 });
  await expect.poll(() => ringed(job)).toBe(true);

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

  // With the last in, it's at the submit: its AI has no more to do.
  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
  await expect(cardIn(panel)).toHaveCount(0);
  expect((await siteSaw(job)).submissions).toBe(0);
  expect(openRouter.seen.agentRequests).toHaveLength(2);

  // Two the form doesn't need are still empty. Asked to keep filling, it goes on with those, and
  // asks them each its AI can't answer, once.
  await panel.getByRole('button', { name: 'Keep filling' }).click();
  await expect(cardIn(panel).getByRole('heading')).toHaveText('Cover Letter');
  await cardIn(panel).getByRole('button', { name: 'Skip' }).click();
  await expect(cardIn(panel).getByRole('heading')).toHaveText('How did you hear about this job?');
  await cardIn(panel).getByRole('button', { name: 'A job board' }).click();
  await expect(runStatus(panel)).toHaveText(
    'Ready to submit. You left “Cover Letter” empty. Check the form, then submit it yourself.',
  );
  await expect(panel.getByRole('button', { name: 'Back to the form' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Keep filling' })).toHaveCount(0);
  expect((await siteSaw(job)).submissions).toBe(0);
  expect(openRouter.seen.agentRequests).toHaveLength(3);
});

test('asks whether to go on where it stopped on its way, naming what they skipped, each with “Show me”', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  const { why, idOf, submit } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'ask_user', ids: [idOf(WORK)], question: 'May you work there?' },
    { action: 'click', id: submit },
  );

  // Its AI has still to come to a question the form doesn't need, so skipping these isn't the end.
  await applyOn(panel, 'It needs you for 2 questions.');
  for (const question of [WORK, SPONSORSHIP]) {
    await expect(cardIn(panel).getByRole('heading')).toHaveText(question);
    await cardIn(panel).getByRole('button', { name: 'Skip' }).click();
  }
  await expect(runStatus(panel)).toHaveText('It needs you for 2 questions on the page.');
  await expect(cardIn(panel).getByRole('listitem')).toContainText([
    `“${WORK}”`,
    `“${SPONSORSHIP}”`,
  ]);
  // "Show me" brings the second to the middle of the page's window.
  const sponsorship = job.getByLabel(SPONSORSHIP);
  await job.evaluate(() => {
    window.scrollTo(0, 0);
  });
  expect(await offMiddle(job, sponsorship)).toBeGreaterThan(100);
  await cardIn(panel).getByRole('button', { name: 'Show me' }).nth(1).click();
  await expect.poll(() => offMiddle(job, sponsorship)).toBeLessThan(30);

  await cardIn(panel).getByRole('button', { name: 'Carry on' }).click();
  await expect(runStatus(panel)).toHaveText(
    'Ready to submit. You left 2 questions empty. Check the form, then submit it yourself.',
  );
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

test('hands over at the submit with a notice of cookies open that asks more than the form', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  await answerBoards(context, {
    'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100': {
      location: { name: 'Oslo, Norway' },
    },
  });
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await job.evaluate(() => {
    const tick = (partner: number) =>
      `<label><input type="checkbox" /> Partner ${String(partner)}</label>`;
    const ticks = Array.from({ length: 24 }, (_, partner) => tick(partner + 1)).join('');
    const notice = `<div role="dialog" aria-label="Cookies">${ticks}<button>Apply</button></div>`;
    document.body.insertAdjacentHTML('beforeend', notice);
  });
  const { why, submit: send } = await idsOn(serviceWorker, GREENHOUSE);
  openRouter.agentSteps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'click', id: send },
  );

  await applyOn(panel, 'Ready to submit. Check it, then submit it yourself.');
  await expect(job.getByLabel(QUESTION)).toHaveValue('The harbour at first light.');
  // Nothing of the notice's is touched, and the button they're shown is the application's.
  await expect(job.getByRole('dialog').getByRole('checkbox', { checked: true })).toHaveCount(0);
  const submit = job.getByRole('button', { name: 'Submit application' });
  await expect.poll(() => offMiddle(job, submit)).toBeLessThan(60);
  expect((await siteSaw(job)).submissions).toBe(0);
});
