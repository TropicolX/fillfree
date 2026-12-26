import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { panelBeside, PERSONIO, runStatus, siteSaw } from './sites';

/*
 * The stand-in for an employer's form on Personio, and fillfree on it: a site it came allowed on,
 * so the form is read as it opens, and the resume goes in the one of its file inputs that asks for
 * it.
 */

test('reads the form by itself as it opens, and fills it', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, PERSONIO);

  await expect(runStatus(panel)).toHaveText(/^Ready to fill 5 of 7 fields\.$/);
  await panel.getByRole('button', { name: 'Fill it' }).click();

  await expect(runStatus(panel)).toHaveText(/^Filled 5 of 7 fields\. 2 left for you\./);
  expect(await siteSaw(job)).toEqual({
    submissions: 0,
    state: {
      first_name: 'Alex',
      last_name: 'Rivera',
      email: 'alex.rivera@example.com',
      phone: '+1 555 0100 200',
      'documents.cv': 'alex-rivera.pdf',
    },
  });
});
