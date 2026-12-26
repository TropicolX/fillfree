import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { panelBeside, runStatus, siteSaw, TEAMTAILOR } from './sites';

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
