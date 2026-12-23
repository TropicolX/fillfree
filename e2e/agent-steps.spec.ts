import { expect } from './fixtures';
import { setUp, test } from './agent-setup';
import { panelBeside, runStatus, siteSaw, WORKDAY } from './sites';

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

  await expect(runStatus(panel)).toHaveText('Ready to submit. Check it, then submit it yourself.');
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
