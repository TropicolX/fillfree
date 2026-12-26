import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { GREENHOUSE, GREENHOUSE_JOBS, panelBeside, runStatus, serveAt } from './sites';

/*
 * Beside an employer's list of jobs on a board, whose search and filters are no application's: the
 * panel offers to fill nothing there, and reads the form once one of the jobs is opened.
 */

test('an employer’s list of jobs is no application, and a job opened from it is', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE_JOBS);
  await serveAt(job, GREENHOUSE);

  const toStart = panel.getByRole('heading', { name: 'open a job to start.' });
  await expect(toStart).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Fill it' })).toHaveCount(0);

  await job.getByRole('link', { name: 'Harbour Pilot' }).click();
  await expect(runStatus(panel)).toHaveText(/^Ready to fill \d+ of \d+ fields\.$/);
  await expect(toStart).toHaveCount(0);

  await job.goBack();
  await expect(toStart).toBeVisible();
});
