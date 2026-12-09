import { expect, test } from './fixtures';
import { giveResume, saveAnswers } from './onboarding-steps';
import { answerBoards, GREENHOUSE, panelBeside, runStatus, siteSaw } from './sites';

/*
 * A question about the right to work that names no country, on Greenhouse's stand-in: "…in the
 * country this job is based in?" and "…to work there?". The side panel asks the job's board where
 * it's posted, and answers both from the saved answers for there. The board is a stand-in too:
 * nothing reaches the real one.
 */

const GREENHOUSE_JOB = 'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs/4100';

/** Alex Rivera's resume, and answers saying they can work in Kenya and need sponsorship elsewhere. */
async function kenyan(page: Parameters<typeof giveResume>[0], extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await saveAnswers(
    page,
    ['KE'],
    [
      { topic: 'work', country: 'KE', choice: 'yes' },
      { topic: 'elsewhere', choice: 'sponsor' },
    ],
  );
}

test('answers the right to work for where the job’s board says it’s posted, and says so first', async ({
  context,
  page,
  extensionId,
}) => {
  await kenyan(page, extensionId);
  await answerBoards(context, { [GREENHOUSE_JOB]: { location: { name: 'Oslo, Norway' } } });
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);

  // Norway is "everywhere else" for them: not authorised, and sponsorship needed.
  const proposed = panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
  await expect(proposed.filter({ hasText: 'country this job' })).toContainText('No');
  await expect(proposed.filter({ hasText: 'sponsorship' })).toContainText('Yes');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toContainText('Filled');

  expect((await siteSaw(job)).state).toMatchObject({ question_4102: 'No', question_4103: 'Yes' });
  expect((await siteSaw(job)).submissions).toBe(0);
});

test('leaves both to the person where the board can’t say where the job is', async ({
  context,
  page,
  extensionId,
}) => {
  await kenyan(page, extensionId);
  // No answer from the board: every test's boards say "Not Found".
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);

  const proposed = panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
  await expect(proposed.first()).toBeVisible();
  await expect(proposed.filter({ hasText: 'sponsorship' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toContainText('Filled');

  expect((await siteSaw(job)).state).toMatchObject({ question_4102: '', question_4103: '' });
});
