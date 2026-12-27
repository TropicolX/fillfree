import { expect } from './fixtures';
import { idsOn, setUp, test } from './agent-setup';
import { panelBeside, runStatus, siteSaw, WORKABLE } from './sites';

/*
 * fillfree's agent on a form that takes jobs and schools one at a time, as Workable's does: code
 * puts in every one before the model's turn, and "Undo the fill" takes them out again.
 */

test('the agent’s run adds every job and school, says each, and an undo takes them all out', async ({
  context,
  page,
  extensionId,
  serviceWorker,
  openRouter,
}) => {
  await setUp(page, extensionId);
  const { panel, job } = await panelBeside(context, extensionId, WORKABLE);
  const jobs = () => job.locator('[data-ui="experience"] dd[data-ui="title"]').allTextContents();
  const schools = job.locator('[data-ui="education"] dd[data-ui="school"]');
  await expect(runStatus(panel)).toHaveText(/, and add 2 jobs and a school\.$/);
  const { submit } = await idsOn(serviceWorker, WORKABLE);
  openRouter.agentSteps.push({ action: 'click', id: submit });

  await panel.getByRole('button', { name: 'Fill and answer with my AI' }).click();

  await expect(panel.getByRole('button', { name: 'Back to the form' })).toBeVisible();
  expect(await jobs()).toEqual(['Senior Product Designer', 'Product Designer']);
  await expect(schools).toHaveText(['Example State University']);
  await panel.getByRole('button', { name: /^Show all/ }).click();
  const log = panel.getByRole('list', { name: 'What fillfree did' });
  // Each as a fill's log has it, with the dates to look at: the resume gives only their years.
  await expect(log.getByText(/^Added /)).toHaveText([
    'Added Product Designer, Tessel Check “Start date” and “End date”.',
    'Added Senior Product Designer, Parcel Check “Start date”.',
    'Added B.A. Design, Example State University Check “Start date” and “End date”.',
  ]);
  // Its AI is told they're in, as the page shows them as words and not as fields.
  expect(JSON.stringify(openRouter.seen.agentRequests)).toContain(
    'Senior Product Designer, Parcel',
  );

  await panel.getByRole('button', { name: 'Undo the fill' }).click();

  await expect(panel.getByText(/^Emptied .*, and took out 2 jobs and a school\.$/)).toBeVisible();
  expect(await jobs()).toEqual([]);
  await expect(schools).toHaveCount(0);
  expect((await siteSaw(job)).submissions).toBe(0);
});
