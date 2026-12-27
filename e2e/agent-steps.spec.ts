import { expect } from './fixtures';
import { setUp, test } from './agent-setup';
import { ASHBY, panelBeside, runStatus, siteSaw, WORKDAY } from './sites';

/*
 * fillfree's agent through an application of several steps (SPEC 4.9), from the side panel on the
 * Workday stand-in, a run of steps at one address: code fills each step as it comes, the model
 * presses on, the resume goes with it, the live log tells each step, and once it stops for the
 * person they're told outside the panel too. The real extension, its script on the page, and the
 * model's turns played by the stand-in for OpenRouter, naming what they press by its words.
 */

test('moves through every step of an application, says each as it goes, and tells the person when it stops', async ({
  context,
  page,
  extensionId,
  openRouter,
}) => {
  await setUp(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, WORKDAY);
  const onward = { action: 'click', on: 'Save and Continue' };
  // Four steps to press on from, then the review's submit, which "review before submit" stops at.
  openRouter.agentSteps.push(onward, onward, onward, onward, { action: 'click', on: 'Submit' });
  const steps = job.getByRole('list', { name: 'Application steps' });

  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();
  // The stop is there as it works.
  await expect(panel.getByRole('button', { name: 'Stop' })).toBeVisible();

  // Five steps, each read until it holds still before the next: some 3.5 seconds of a quick machine.
  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.', {
    timeout: 15_000,
  });
  await expect(steps.locator('[aria-current="step"]')).toHaveText('Review');
  // Each step pressed on from is a line of the log, after what code filled there: folded once
  // it's over, and opened.
  await panel.getByRole('button', { name: /^Show all/ }).click();
  await expect(panel.getByText('Pressed “Save and Continue”')).toHaveCount(4);
  const log = panel.getByRole('list', { name: 'What fillfree did' });
  await expect(log.getByText('Filled your email and phone')).toBeVisible();
  await expect(log.getByText('Attached your resume')).toBeVisible();
  const saw = await siteSaw(job);
  expect(saw.submissions).toBe(0);
  // What code put in on the first step is still held, and the resume went with it.
  expect(saw.state).toMatchObject({ firstName: 'Alex', resume: 'alex-rivera.pdf' });
  await expect(panel.getByRole('button', { name: 'Stop' })).toBeHidden();

  // Told outside the panel: one notification, and the toolbar icon marked until they go back.
  const notifications = await panel.evaluate(() => chrome.notifications.getAll());
  expect(Object.keys(notifications)).toHaveLength(1);
  expect(await panel.evaluate(() => chrome.action.getBadgeText({}))).toBe(' ');
  await panel.getByRole('button', { name: 'Back to the form' }).click();
  await expect.poll(() => panel.evaluate(() => chrome.action.getBadgeText({}))).toBe('');
});

test('stops at the “Apply” of a last step that asks one thing, in no form, as at any submit', async ({
  context,
  page,
  extensionId,
  openRouter,
}) => {
  await setUp(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, ASHBY);
  // An application of two steps in no form. Its last "Apply" reads as one on a job's page would.
  await job.evaluate(() => {
    const step = (...questions: string[]) =>
      questions.map((words) => `<p><label>${words} <input type="text" /></label></p>`).join('');
    const main = document.createElement('main');
    main.innerHTML = `<h1>Harbour Pilot</h1>${step('First name', 'Last name')}
      <button type="button">Next</button>`;
    document.body.replaceChildren(main);
    const pressed = (then: () => void) => {
      main.querySelector('button')?.addEventListener('click', then);
    };
    pressed(() => {
      main.innerHTML = `<h1>Harbour Pilot</h1>${step('A boat you’ve sailed')}
        <button type="button">Apply</button><output>Not sent</output>`;
      pressed(() => {
        main.querySelector('output')?.replaceChildren('Sent');
      });
    });
  });
  await expect(panel.getByText('First name')).toBeVisible();
  openRouter.agentSteps.push(
    { action: 'click', on: 'Next' },
    { action: 'click', on: 'Apply' },
    { action: 'stop', reason: 'Done.' },
  );

  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
  await expect(job.getByRole('textbox', { name: 'A boat you’ve sailed' })).toBeVisible();
  await expect(job.getByRole('status')).toHaveText('Not sent');
});
