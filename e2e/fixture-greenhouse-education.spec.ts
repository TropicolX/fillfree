import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import {
  cardIn,
  GREENHOUSE,
  GREENHOUSE_EDUCATION,
  openStandIn,
  panelBeside,
  runStatus,
  siteSaw,
} from './sites';
import { putRecord, readStore } from './storage';

/*
 * The stand-in's second Greenhouse posting, with a place search and an education section, as
 * the real form measured. The place search answers words 1.8 seconds after they're typed, past
 * fillfree's usual wait. The education lists load their choices as they open and search them by
 * the words typed, so a resume's "B.A." finds no "Bachelor's" by its words, and only the M.B.A.
 */

test('the education section’s lists load their choices as they open, and search them by the words typed', async ({
  page,
}) => {
  await openStandIn(page, GREENHOUSE_EDUCATION);
  await page.getByRole('combobox', { name: 'Degree' }).click();
  await expect(page.getByRole('listbox')).toHaveText('Loading...');
  await expect(page.getByRole('option')).toHaveCount(7);

  await page.keyboard.type('B.A.');
  await expect(page.getByRole('option')).toHaveText(['Master of Business Administration (M.B.A.)']);
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('Bachelor');
  await expect(page.getByRole('option')).toHaveText(["Bachelor's"]);

  // A person's Escape shuts it. An Escape a script sends doesn't, and its key coming up opens it.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  const degree = page.getByRole('combobox', { name: 'Degree' });
  await degree.dispatchEvent('keydown', { key: 'Escape' });
  await degree.dispatchEvent('keyup', { key: 'Escape' });
  await expect(page.getByRole('option')).toHaveCount(7);

  // The board's first posting has no such section.
  await openStandIn(page, GREENHOUSE);
  await expect(page.getByRole('combobox', { name: 'Degree' })).toHaveCount(0);
});

test('the place search shows nothing for no words, and answers words a moment later', async ({
  page,
}) => {
  await openStandIn(page, GREENHOUSE_EDUCATION);
  await page.getByRole('combobox', { name: 'Location (City)' }).click();
  await expect(page.getByRole('listbox')).toHaveText('No options');
  await page.keyboard.type('Portland');
  await expect(page.getByRole('listbox')).toHaveText('Loading...');
  await expect(page.getByRole('option')).toHaveCount(3);
});

test('a run waits for the place search and chooses the town by its parts, the resume’s degree by its level and “Other” for the school the list doesn’t have, and leaves the discipline', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE_EDUCATION);
  // The four lists are planned too: the first posting's 7 of 16, the place, and the school, the
  // degree and the discipline the resume gives.
  await expect(runStatus(panel)).toHaveText('Ready to fill 11 of 20 fields.');

  await panel.getByRole('button', { name: 'Fill it' }).click();
  // Each list waits for what its words find, the place search longer, so this run is longer.
  await expect(runStatus(panel)).toHaveText('Filled 10 of 20 fields. 10 left for you.', {
    timeout: 15_000,
  });

  // "Portland, OR" is the Portland in Oregon. "B.A. Design, Example State University": the
  // list's own words for the degree, "Other" for the school, which it only shows once it's searched
  // for, and no discipline of the resume's.
  const saw = await siteSaw(job);
  expect(saw.state).toMatchObject({
    'candidate-location': 'Portland, Oregon, United States',
    'school--0': 'Other',
    'degree--0': "Bachelor's",
    'discipline--0': '',
  });
  expect(saw.submissions).toBe(0);
  await panel.getByRole('button', { name: 'Show all' }).click();
  await expect(panel.getByText('Chose “Other”, as your school isn’t in the list')).toBeVisible();
  // Every list it worked in is left shut.
  await expect(job.getByRole('listbox')).toHaveCount(0);
});

test('a school the list only has a near name for is asked in the panel, with those names and “Other”, and so is a discipline it doesn’t have', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  // The resume's school, by a name the list has another way round.
  const [id] = (await readStore(page, 'fillfree', 'profiles')) as string[];
  const profile = (await readStore(page, 'fillfree', 'profiles', id)) as {
    education: { institution: string }[];
  };
  for (const each of profile.education) each.institution = 'University of Saltmarsh';
  await putRecord(page, 'fillfree', 'profiles', profile);
  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE_EDUCATION);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 9 of 20 fields. 11 left for you.', {
    timeout: 15_000,
  });

  await expect(cardIn(panel).getByRole('heading', { name: 'Cover Letter' })).toBeVisible();
  await cardIn(panel).getByRole('button', { name: 'Skip' }).click();
  const near = cardIn(panel).getByRole('group', { name: 'What the form found for “saltmarsh”' });
  await expect(near.getByRole('button')).toHaveText(['Saltmarsh University', 'Other']);
  await expect(job.getByRole('listbox')).toHaveCount(0);
  await near.getByRole('button', { name: 'Saltmarsh University' }).click();

  const studied = cardIn(panel).getByRole('group', { name: 'Discipline' });
  await expect(studied.getByRole('button')).toHaveCount(7);
  await studied.getByRole('button', { name: 'Graphic Design' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 11 of 20 fields. 9 left for you.');

  const saw = await siteSaw(job);
  expect(saw.state).toMatchObject({
    'school--0': 'Saltmarsh University',
    'discipline--0': 'Graphic Design',
  });
  expect(saw.submissions).toBe(0);
});
