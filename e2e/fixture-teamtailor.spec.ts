import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { cardIn, panelBeside, runStatus, siteSaw, TEAMTAILOR } from './sites';
import { clearStore } from './storage';

/*
 * The stand-in for an employer's posting on Teamtailor, and fillfree on it: a site it came allowed
 * on. Its form comes in the posting's place, at the same address, so the panel has to notice.
 */

test('says to open the form on the posting, and reads it once it’s drawn there', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, TEAMTAILOR);
  await expect(runStatus(panel)).toHaveText(
    'This page is the job’s posting. Its form is on a page of its own.',
  );
  await expect(panel.getByRole('button', { name: 'Go to the application' })).toBeVisible();

  await job.getByRole('button', { name: 'Apply for this job' }).click();
  await expect(runStatus(panel)).toHaveText(/^Ready to fill 5 of 6 fields\.$/);
  await panel.getByRole('button', { name: 'Fill it' }).click();

  // The file's box is an empty one again, with the file's name beside it once it's sent up.
  await expect(job.getByRole('link', { name: 'alex-rivera.pdf' })).toBeVisible();
  await expect(runStatus(panel)).toHaveText(/^Filled 5 of 6 fields\. 1 left for you\./);
  expect(await siteSaw(job)).toEqual({
    submissions: 0,
    state: {
      'candidate[first_name]': 'Alex',
      'candidate[last_name]': 'Rivera',
      'candidate[email]': 'alex.rivera@example.com',
      'candidate[phone]': '+1 555 0100 200',
      candidate_resume_remote_url: 'alex-rivera.pdf',
    },
  });
});

test('takes a resume chosen on its card, and doesn’t ask for it again while the site sends it off', async ({
  context,
  page,
  extensionId,
}) => {
  // The profile is there, and no file of the resume is, so a run has none to attach.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await clearStore(page, 'fillfree', 'files');
  const { panel, job } = await panelBeside(context, extensionId, TEAMTAILOR);
  await job.getByRole('button', { name: 'Apply for this job' }).click();
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled 4 of 6 fields\. 2 left for you\./);

  await expect(cardIn(panel).getByRole('heading')).toHaveText(/^Upload CV/);
  await cardIn(panel)
    .locator('input[type="file"]')
    .setInputFiles('src/resume/fixtures/alex-rivera.pdf');

  await expect(job.getByRole('link', { name: 'alex-rivera.pdf' })).toBeVisible();
  await expect(runStatus(panel)).toHaveText(/^Filled 5 of 6 fields\. 1 left for you\./);
  await expect(cardIn(panel).getByRole('heading')).toHaveText(/privacy policy/);
  expect((await siteSaw(job)).submissions).toBe(0);
});
