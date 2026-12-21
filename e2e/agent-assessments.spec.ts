import { expect } from './fixtures';
import { idsOn, QUESTION, setUp, test } from './agent-setup';
import { cardIn, GREENHOUSE, panelBeside, runStatus, type StandIn } from './sites';

/*
 * SPEC 2.4's assessments, end to end: a page with one of each kind stops the agent's run with a
 * "One for you" card before its model is asked anything, and once the person carries on, the
 * model is shown none of them and none is done for them (DESIGN 6, "An assessment"). From the
 * side panel, with the real extension and driver, and the stand-in for OpenRouter playing the
 * model.
 */

/** An application with one of each, served under the Greenhouse host, where fillfree may work. */
const ASSESSMENTS: StandIn = {
  origin: GREENHOUSE.origin,
  file: 'handovers/assessments.html',
  address: `${GREENHOUSE.origin}/practice-studio/jobs/4304`,
};

/** Words of the four on the page, none of which may reach the model. */
const THEIRS = ['rate limiter', 'take-home', 'video', '30-minute'];

test('a page with each assessment stops the run with a “one for you” card, and no request is made about it', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, ASSESSMENTS);

  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();

  await expect(runStatus(panel)).toHaveText(
    'This page has a test of what you know, a take-home task, an answer to record and a timed test. Do them, then carry on.',
  );
  await expect(panel.getByText('One for you')).toBeVisible();
  await expect(panel.getByText('Done them on the page?')).toBeVisible();
  // Code filled what it knows first, and the model was asked nothing.
  await expect(job.getByLabel('First name')).not.toHaveValue('');
  expect(openRouter.seen.agentRequests).toHaveLength(0);

  // Carried on with all four left: the model does the rest, and the submit is the person's.
  const { why, submit } = await idsOn(serviceWorker, ASSESSMENTS);
  openRouter.agentSteps.push(
    { action: 'fill', id: why, value: 'The harbour at first light.' },
    { action: 'click', id: submit },
  );
  await panel.getByRole('button', { name: 'Carry on' }).click();

  // Each of theirs still empty at the submit, in the form's words: the timed test is a button.
  await expect(runStatus(panel)).toHaveText('It needs you for 3 questions on the page.');
  // Each with "Show me" under its words.
  await expect(cardIn(panel).getByRole('listitem')).toHaveCount(3);
  await expect(cardIn(panel).getByRole('listitem')).toContainText([
    '“How would you design a rate limiter?”',
    '“Please upload your take-home task.”',
    '“Record a short video introducing yourself.”',
  ]);
  await expect(job.getByLabel(QUESTION)).toHaveValue('The harbour at first light.');
  expect(openRouter.seen.agentRequests).toHaveLength(2);
  const asked = JSON.stringify(openRouter.seen.agentRequests);
  for (const words of THEIRS) expect(asked).not.toContain(words);
  // Nothing of theirs done: the test unanswered, its start never pressed, nothing sent.
  await expect(job.getByLabel('How would you design a rate limiter?')).toHaveValue('');
  const saw = await job.evaluate(
    () =>
      (window as unknown as { practiceStudio: { submissions: number; started: number } })
        .practiceStudio,
  );
  expect(saw).toMatchObject({ submissions: 0, started: 0 });
});
