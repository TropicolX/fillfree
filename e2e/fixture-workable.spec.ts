import { expect, test } from './fixtures';
import { giveResume, saveAnswers } from './onboarding-steps';
import { cardIn, panelBeside, runStatus, siteSaw, WORKABLE } from './sites';

/*
 * The stand-in for an application on Workable, and fillfree on it: a yes or no there is the site's
 * own radio buttons, each drawn around one of the browser's that no one can see.
 */

test('fills a yes or no from what’s saved, and asks the other on a card in its own words', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await saveAnswers(page, [], [{ topic: 'moving', choice: 'yes' }]);
  const { panel, job } = await panelBeside(context, extensionId, WORKABLE);
  const answer = (name: string) => job.getByRole('radio', { name });

  await expect(runStatus(panel)).toHaveText('Ready to fill 4 of 5 fields.');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 4 of 5 fields. 1 left for you.');
  await expect(answer('Are you willing to relocate? YES')).toBeChecked();

  // Asked by its question, with the page's own two words to answer it.
  const card = cardIn(panel);
  await expect(card.getByRole('heading')).toHaveText('Do you hold a boat licence?');
  await card.getByRole('button', { name: 'NO', exact: true }).click();

  await expect(runStatus(panel)).toHaveText('Filled all 5 fields. Check it before you go on.');
  await expect(answer('Do you hold a boat licence? NO')).toBeChecked();
  expect(await siteSaw(job)).toEqual({
    submissions: 0,
    state: {
      firstname: 'Alex',
      lastname: 'Rivera',
      email: 'alex.rivera@example.com',
      QA_1: 'true',
      QA_2: 'false',
    },
  });
});
