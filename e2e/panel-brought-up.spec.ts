import { expect, test } from './fixtures';
import { giveResume, saveAnswers } from './onboarding-steps';
import { GREENHOUSE, panelBeside, runStatus, siteSaw } from './sites';

/*
 * A form that asks more once some of it is answered: Greenhouse draws a list for the person's race
 * only once "No" is chosen to being Hispanic or Latino. What they've said once answers both, so
 * both go in at one press of "Fill it", with no AI connected.
 */

test('fills a question that one of its own answers brings up, and takes both out again', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await saveAnswers(page, [], [{ topic: 'ethnicity', choice: 'groups', groups: ['asian'] }]);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  const race = job.getByLabel('Please identify your race');
  await expect(runStatus(panel)).toContainText('Ready to fill');
  await expect(race).toHaveCount(0);

  await panel.getByRole('button', { name: 'Fill it' }).click();

  await expect(runStatus(panel)).toContainText('left for you');
  await expect(race).toBeVisible();
  expect((await siteSaw(job)).state).toMatchObject({
    hispanic_ethnicity: 'No',
    race: 'Asian',
  });
  // It's nobody's to answer: no card asks it, and it isn't in what's left.
  await expect(panel.getByRole('main')).not.toContainText('Please identify your race');

  await panel.getByRole('button', { name: 'Undo the fill' }).click();

  await expect(race).toHaveCount(0);
  await expect.poll(async () => (await siteSaw(job)).state['hispanic_ethnicity']).toBe('');
});
