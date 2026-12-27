import { expect, test } from './fixtures';
import { giveResume, saveAnswers } from './onboarding-steps';
import { cardIn, panelBeside, runStatus, siteSaw, WORKABLE } from './sites';

/*
 * The stand-in for an application on Workable, and fillfree on it: a yes or no there is the site's
 * own radio buttons, each drawn around one of the browser's that no one can see, and a dropdown is
 * a text field nothing can be typed into, whose choices are there only while it's open.
 */

test('fills a yes or no and a dropdown from what it knows, and asks the others on cards', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await saveAnswers(page, [], [{ topic: 'moving', choice: 'yes' }]);
  const { panel, job } = await panelBeside(context, extensionId, WORKABLE);
  const answer = (name: string) => job.getByRole('radio', { name });
  const dropdown = (name: string) => job.getByRole('combobox', { name });
  const anyOpen = job.getByRole('listbox');

  // Its page's title is "Harbour Pilot - Practice Studio - Application".
  await expect(panel.getByRole('heading', { name: 'Harbour Pilot', exact: true })).toBeVisible();
  await expect(runStatus(panel)).toHaveText('Ready to fill 5 of 8 fields.');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 5 of 8 fields. 3 left for you.');
  await expect(answer('Are you willing to relocate? YES')).toBeChecked();
  await expect(dropdown('Which country do you live in?')).toHaveValue('United States');

  // Asked by its question, with the page's own two words to answer it.
  const card = cardIn(panel);
  await expect(card.getByRole('heading')).toHaveText('Do you hold a boat licence?');
  await card.getByRole('button', { name: 'NO', exact: true }).click();
  await expect(answer('Do you hold a boat licence? NO')).toBeChecked();

  // A dropdown's choices are read by opening it, and it's shut again before its card asks.
  await expect(card.getByRole('heading')).toHaveText('Which harbour would you work from?');
  await expect(card.getByRole('button', { name: 'Fjordvik' })).toBeVisible();
  await expect(anyOpen).toHaveCount(0);
  await card.getByRole('button', { name: 'Fjordvik' }).click();
  await expect(dropdown('Which harbour would you work from?')).toHaveValue('Fjordvik');
  await expect(anyOpen).toHaveCount(0);

  // A photo is theirs to give, under its question's name and not its button's.
  await expect(runStatus(panel)).toHaveText('Filled 7 of 8 fields. 1 left for you.');
  await expect(panel.getByText('Photo', { exact: true })).toBeVisible();
  expect(await siteSaw(job)).toEqual({
    submissions: 0,
    state: {
      firstname: 'Alex',
      lastname: 'Rivera',
      email: 'alex.rivera@example.com',
      QA_1: 'true',
      QA_2: 'false',
      CA_1: 'United States',
      CA_2: 'Fjordvik',
    },
  });
});
