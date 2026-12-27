import { expect, test } from './fixtures';
import { giveResume, saveAnswers } from './onboarding-steps';
import { cardIn, panelBeside, runStatus, siteSaw, WORKABLE } from './sites';

/*
 * The stand-in for an application on Workable, and fillfree on it: a yes or no there is the site's
 * own radio buttons, each drawn around one of the browser's that no one can see, a dropdown is a
 * text field nothing can be typed into, whose choices are there only while it's open, and jobs and
 * schools go in one at a time.
 */

/** The school and the latest job on the resume, as the site has them once each is updated. */
const SCHOOL = {
  school: 'Example State University',
  field_of_study: 'Design',
  degree: 'B.A.',
  start_date: '01/2010',
  end_date: '01/2014',
};
const LATEST = {
  title: 'Senior Product Designer',
  company: 'Parcel',
  start_date: '01/2021',
  current: true,
};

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
  await expect(runStatus(panel)).toHaveText(
    'Ready to fill 5 of 8 fields, and add a job and a school.',
  );
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 15 of 20 fields. 4 left for you.');
  await expect(answer('Are you willing to relocate? YES')).toBeChecked();
  await expect(dropdown('Which country do you live in?')).toHaveValue('United States');

  // What the resume doesn't say of the job that's open is asked as that job's.
  const card = cardIn(panel);
  await expect(card.getByText('Experience 1', { exact: true })).toBeVisible();
  await expect(card.getByRole('heading')).toHaveText('Industry');
  await card.getByRole('button', { name: 'Skip' }).click();

  // Asked by its question, with the page's own two words to answer it.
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
  await expect(runStatus(panel)).toHaveText('Filled 17 of 20 fields. 2 left for you.');
  await expect(panel.getByText('Photo', { exact: true })).toBeVisible();

  // The job and the school are open with every part in, and go in as the person updates each.
  for (const section of ['Education', 'Experience']) {
    await job.getByRole('button', { name: 'Update' }).first().click();
    await expect(job.getByRole('button', { name: `Add ${section}` })).toBeEnabled();
  }
  expect(await siteSaw(job)).toMatchObject({
    submissions: 0,
    state: {
      education: [SCHOOL],
      experience: [LATEST],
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

test('adds the job that isn’t in yet, where the person has put one in themself', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { panel, job } = await panelBeside(context, extensionId, WORKABLE);
  await job.getByRole('button', { name: 'Add Experience' }).click();
  await job.getByLabel('Title').fill(LATEST.title);
  await job.getByLabel('Company').fill('Parcel, Inc.');
  await job.getByRole('button', { name: 'Update' }).click();
  await panel.reload();

  await expect(runStatus(panel)).toHaveText(
    'Ready to fill 4 of 8 fields, and add a job and a school.',
  );
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(job.getByLabel('Title')).toHaveValue('Product Designer');
  await expect(job.getByLabel('Company')).toHaveValue('Tessel');
});

test('offers the next job once the person has put the open one away', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { panel, job } = await panelBeside(context, extensionId, WORKABLE);
  const experience = job.locator('[data-ui="experience"]');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(experience.getByLabel('Title')).toHaveValue(LATEST.title);
  await expect(runStatus(panel)).toHaveText(/^Filled/);

  await experience.getByRole('button', { name: 'Update' }).click();

  await expect(runStatus(panel)).toHaveText('Ready to add a job.');
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(experience.getByLabel('Title')).toHaveValue('Product Designer');
});
