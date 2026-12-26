import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { panelBeside, RECRUITEE, runStatus, siteSaw } from './sites';

/*
 * The stand-in for an employer's form on Recruitee, and fillfree on it: a site it came allowed on,
 * so the form is read as it opens, with nothing for the person to allow.
 */

test('reads the form by itself as it opens, and fills it', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, RECRUITEE);

  await expect(runStatus(panel)).toHaveText(/^Ready to fill 4 of \d fields\.$/);
  await panel.getByRole('button', { name: 'Fill it' }).click();

  await expect(runStatus(panel)).toHaveText(/^Filled 4 of \d fields\./);
  expect(await siteSaw(job)).toEqual({
    submissions: 0,
    state: {
      'candidate.name': 'Alex Rivera',
      'candidate.email': 'alex.rivera@example.com',
      // Its box starts on a calling code, which is no number yet.
      'candidate.phone': '+1 555 0100 200',
      'candidate.cv': 'alex-rivera.pdf',
    },
  });
});
