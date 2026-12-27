import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { panelBeside, PERSONIO, ringed, runStatus, siteSaw, TEAMTAILOR } from './sites';

/*
 * An undo where the site has taken the resume out of its file input and lists it beside, as the
 * stand-ins for Personio and Teamtailor do: the rest is emptied, and the resume is said to be in
 * still, ringed by its name on the page. Nothing is submitted.
 */

test.beforeEach(async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
});

test('an undo on Personio says the resume it took is still in, and where', async ({
  context,
  extensionId,
}) => {
  const { panel, job } = await panelBeside(context, extensionId, PERSONIO);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled 5 of 7 fields\./);

  await panel.getByRole('button', { name: 'Undo the fill' }).click();

  const still = panel.getByRole('region', { name: 'Still filled in' });
  await expect(still.getByRole('status')).toHaveText(
    'fillfree couldn’t empty this field. Change it on the page.',
  );
  await expect(still.getByRole('listitem')).toHaveText(/^“CV”Show me$/);
  await expect(panel.getByText('Emptied 4 fields.', { exact: true })).toBeVisible();
  await expect(runStatus(panel)).toHaveText('Ready to fill 4 of 7 fields. 1 is filled already.');
  expect((await siteSaw(job)).state).toEqual({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    'documents.cv': 'alex-rivera.pdf',
  });

  // From the page's top in a low window, "Show me" brings the file's name back into view, ringed.
  const name = job.getByText('alex-rivera.pdf', { exact: true });
  await job.setViewportSize({ width: 1000, height: 300 });
  await job.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await expect(name).not.toBeInViewport();
  await still.getByRole('button', { name: 'Show me' }).click();
  await expect(name).toBeInViewport();
  expect(await ringed(job)).toBe(true);
});

test('an undo on Teamtailor says the resume it took is still in', async ({
  context,
  extensionId,
}) => {
  const { panel, job } = await panelBeside(context, extensionId, TEAMTAILOR);
  await job.getByRole('button', { name: 'Apply for this job' }).click();
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(job.getByRole('link', { name: 'alex-rivera.pdf' })).toBeVisible();
  await expect(runStatus(panel)).toHaveText(/^Filled 5 of 6 fields\./);

  await panel.getByRole('button', { name: 'Undo the fill' }).click();

  const still = panel.getByRole('region', { name: 'Still filled in' });
  await expect(still.getByRole('listitem')).toHaveText(/^“Upload CV”Show me$/);
  await expect(panel.getByText('Emptied 4 fields.', { exact: true })).toBeVisible();
});
