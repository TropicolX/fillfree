import { expect, test } from './fixtures';
import { giveResume, saveAnswers } from './onboarding-steps';
import { cardIn, panelBeside, runStatus, siteSaw, WORKABLE } from './sites';

/*
 * The stand-in for an application on Workable, and fillfree on it: a yes or no there is the site's
 * own radio buttons, each drawn around one of the browser's that no one can see, a dropdown is a
 * text field nothing can be typed into, whose choices are there only while it's open, and jobs and
 * schools go in one at a time.
 */

/** The school and the jobs on the resume, as the site has them once each is put away. */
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
const BEFORE = {
  title: 'Product Designer',
  company: 'Tessel',
  start_date: '01/2017',
  end_date: '01/2021',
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
    'Ready to fill 5 of 8 fields, and add 2 jobs and a school.',
  );
  await panel.getByRole('button', { name: 'Fill it' }).click();
  // The school and both jobs go in from the one press, the latest on top as the page has them.
  await expect(runStatus(panel)).toHaveText(
    'Filled 5 of 8 fields, and added 2 jobs and a school. 3 left for you.',
  );
  await expect(job.getByRole('button', { name: 'Update' })).toHaveCount(0);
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
  await expect(runStatus(panel)).toHaveText(
    'Filled 7 of 8 fields, and added 2 jobs and a school. 1 left for you.',
  );
  await expect(panel.getByText('Photo', { exact: true })).toBeVisible();

  expect(await siteSaw(job)).toMatchObject({
    submissions: 0,
    state: {
      education: [SCHOOL],
      experience: [LATEST, BEFORE],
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

test('asks for one number where a box can’t take the range they saved, and leaves none made of both', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const range = { currency: 'GBP', min: 45000, max: 55000, per: 'year' as const };
  await saveAnswers(page, [], [{ topic: 'salary', choice: 'range', range }]);
  const { panel, job } = await panelBeside(context, extensionId, WORKABLE);
  // Its box for a number is a plain one whose script keeps only the figures of what's typed.
  await job.evaluate(() => {
    const label = document.createElement('label');
    label.textContent = 'What are your salary expectations?';
    const box = label.appendChild(document.createElement('input'));
    box.addEventListener('input', () => {
      box.value = box.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+$)/g, ',');
    });
    document.querySelector('form')?.prepend(label);
  });
  const pay = job.getByLabel('What are your salary expectations?');
  await panel.reload();
  await panel.getByRole('button', { name: 'Fill it' }).click();

  const card = cardIn(panel);
  await expect(card.getByRole('heading')).toHaveText('What are your salary expectations?');
  await expect(card).toContainText(
    'You saved £45,000 to £55,000 a year. This one’s yours to choose.',
  );
  await expect(pay).toHaveValue('');
  await card.getByRole('textbox').fill('£48,000');
  await card.getByRole('textbox').press('Enter');
  await expect(pay).toHaveValue('48,000');
  await expect(card.getByRole('heading')).toHaveText('Are you willing to relocate?');
});

test('adds the job that isn’t in yet, and an undo takes out that one alone', async ({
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
  await expect(runStatus(panel)).toHaveText(
    'Filled 4 of 8 fields, and added a job and a school. 4 left for you.',
  );
  // The rows on the page, from the top, each by its title.
  const jobs = () => job.locator('[data-ui="experience"] dd[data-ui="title"]').allTextContents();
  expect(await jobs()).toEqual(['Product Designer', 'Senior Product Designer']);

  await panel.getByRole('button', { name: 'Undo the fill' }).click();

  // The country's list has no way to be cleared, so that field is said under the line.
  await expect(
    panel.getByText('Emptied 3 fields, and took out a job and a school.', { exact: true }),
  ).toBeVisible();
  expect(await jobs()).toEqual(['Senior Product Designer']);
  await expect(job.locator('[data-ui="education"] dd')).toHaveCount(0);
});

test('leaves open a job that isn’t on the profile, and offers the rest once it’s put away', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { panel, job } = await panelBeside(context, extensionId, WORKABLE);
  const experience = job.locator('[data-ui="experience"]');
  await job.getByRole('button', { name: 'Add Experience' }).click();
  await experience.getByLabel('Title').fill('Lighthouse Keeper');
  await panel.reload();
  await expect(runStatus(panel)).toHaveText(/, and add a school\.$/);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled .*, and added a school\./);
  await expect(experience.getByLabel('Title')).toHaveValue('Lighthouse Keeper');
  await expect(experience.getByLabel('Company')).toHaveValue('');

  await experience.getByRole('button', { name: 'Update' }).click();

  // The page says a job went in, so the panel looks again.
  await expect(runStatus(panel)).toHaveText(/ add a job\./);
});
