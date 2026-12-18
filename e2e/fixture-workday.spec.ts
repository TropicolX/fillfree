import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';
import { findTraces } from './page-traces';
import {
  cardIn,
  openStandIn,
  panelBeside,
  readFields,
  runStatus,
  siteSaw,
  typeInto,
  WORKDAY,
} from './sites';

/*
 * The stand-in for an application on a Workday careers site, and fillfree on it. Not measured:
 * the real site stops a visit at a bot check, so the first tests hold the stand-in to what's
 * public, not to a page read. The rest say what fillfree does there. A gap still open is written
 * as what should be true and marked as expected to fail, so it turns into a failure to clear the
 * day it's fixed.
 */

/** The answers as the site holds them. */
const held = async (page: Parameters<typeof siteSaw>[0]) => (await siteSaw(page)).state;

test.describe('the Workday stand-in is shaped as public descriptions say', () => {
  test('is a run of steps at one address: “Save and Continue” puts the next step’s questions where the last step’s were', async ({
    page,
  }) => {
    await openStandIn(page, WORKDAY);
    const steps = page.getByRole('list', { name: 'Application steps' });
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('My Information');
    await expect(steps.locator('[aria-current="step"]')).toHaveText('My Information');
    await expect(page.getByRole('button', { name: 'Back' })).toBeHidden();
    const address = page.url();
    await page.getByLabel('First Name').fill('Alex');

    await page.getByRole('button', { name: 'Save and Continue' }).click();

    await expect(page.getByRole('heading', { level: 2 })).toHaveText('My Experience');
    await expect(steps.locator('[aria-current="step"]')).toHaveText('My Experience');
    await expect(page.getByLabel('First Name')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add Work Experience' })).toBeVisible();
    expect(page.url()).toBe(address);

    // Back to the first step, with what was typed there still in it.
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByLabel('First Name')).toHaveValue('Alex');
  });

  test('work experience and education hold no questions until “Add”: each press puts a numbered group under its heading, kept across steps', async ({
    page,
  }) => {
    await openStandIn(page, WORKDAY);
    await page.getByRole('button', { name: 'Save and Continue' }).click();
    await expect(page.getByRole('group')).toHaveCount(0);

    await page.getByRole('button', { name: 'Add Work Experience' }).click();
    await page.getByRole('button', { name: 'Add Work Experience' }).click();
    await page.getByRole('button', { name: 'Add Education' }).click();

    await expect(page.getByRole('group')).toHaveCount(3);
    for (const name of ['Work Experience 1', 'Work Experience 2', 'Education 1']) {
      await expect(page.getByRole('group', { name, exact: true })).toBeVisible();
    }
    // A list in a group just added says "Select One", as every list does until it has a choice.
    await expect(
      page.getByRole('group', { name: 'Education 1' }).getByRole('button', { name: 'Degree' }),
    ).toHaveText('Select One');
    const first = page.getByRole('group', { name: 'Work Experience 1' });
    await expect(first.getByLabel('From')).toHaveAttribute('placeholder', 'MM/YYYY');
    await first.getByLabel('Job Title').fill('Harbour Pilot');

    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Save and Continue' }).click();
    await expect(page.getByRole('group')).toHaveCount(3);
    await expect(first.getByLabel('Job Title')).toHaveValue('Harbour Pilot');
    expect(await held(page)).toMatchObject({ 'jobTitle-1': 'Harbour Pilot' });
  });

  test('a list is a button that shows its choice, “Select One” until there is one, and opens its choices at the end of the page', async ({
    page,
  }) => {
    await openStandIn(page, WORKDAY);
    // The country comes chosen.
    await expect(page.getByRole('button', { name: 'Country' })).toHaveText('Norway');
    const device = page.getByRole('button', { name: 'Phone Device Type' });
    await expect(device).toHaveText('Select One');
    await expect(device).toHaveAttribute('aria-haspopup', 'listbox');

    await device.click();
    const choices = page.getByRole('listbox');
    await expect(choices.getByRole('option')).toHaveText(['Mobile', 'Home', 'Work']);
    // Drawn at the end of the page, outside the question.
    expect(await choices.evaluate((list) => list.parentElement === document.body)).toBe(true);
    await choices.getByRole('option', { name: 'Mobile' }).click();

    await expect(device).toHaveText('Mobile');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    expect(await held(page)).toMatchObject({ country: 'Norway', phoneDeviceType: 'Mobile' });
  });
});

test.describe('fillfree on the Workday stand-in', () => {
  test('reads the first step’s questions, each by its label, with its star', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, WORKDAY);

    const fields = await readFields(serviceWorker, WORKDAY);

    expect(fields.map(({ label, kind, required }) => [label, kind, required])).toEqual([
      ['Have you previously worked for Practice Studio?', 'choice', true],
      ['Country', 'combobox', true],
      ['First Name', 'text', true],
      ['Last Name', 'text', true],
      ['Address Line 1', 'text', true],
      ['City', 'text', true],
      ['Postal Code', 'text', true],
      ['Email Address', 'text', true],
      ['Phone Device Type', 'combobox', true],
      ['Phone Number', 'text', true],
    ]);
  });

  test('reads each list as a question, with the choice it shows', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, WORKDAY);

    const fields = await readFields(serviceWorker, WORKDAY);

    expect(fields.find(({ label }) => label === 'Country')).toMatchObject({
      kind: 'combobox',
      value: 'Norway',
    });
    expect(fields.find(({ label }) => label === 'Phone Device Type')).toMatchObject({
      kind: 'combobox',
      value: '',
    });
  });

  test('fills a box for words so the site holds it, with nothing sent and no trace', async ({
    page,
    serviceWorker,
  }) => {
    await openStandIn(page, WORKDAY);

    expect(await typeInto(serviceWorker, WORKDAY, 'Postal Code', '5003')).toEqual({
      done: true,
      value: '5003',
    });

    expect(await held(page)).toEqual({ country: 'Norway', postalCode: '5003' });
    expect((await siteSaw(page)).submissions).toBe(0);
    expect(await page.evaluate(findTraces)).toEqual([]);
  });

  test('from the side panel: fills each step as “Save and Continue” brings it, attaches the resume, and opens a list from a card', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, WORKDAY);
    await expect(runStatus(panel)).toHaveText('Ready to fill 6 of 10 fields.');
    // The phone's kind is no phone number, and the country is chosen already. No job on the
    // resume is at Practice Studio, so they've not worked there before.
    const proposed = panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem');
    await expect(proposed).toHaveCount(6);
    await expect(proposed).toContainText([
      /^Have you previously worked for Practice Studio\?.*No$/,
      /^First Name.*Alex$/,
      /^Last Name.*Rivera$/,
      /^City.*Portland$/,
      /^Email Address.*alex\.rivera@example\.com$/,
      /^Phone Number.*\+1 555 0100 200$/,
    ]);
    await expect(proposed.filter({ hasText: 'Phone Device Type' })).toHaveCount(0);
    // Nothing of theirs is in the page until "Fill it": only the country the site chose.
    expect(await held(job)).toEqual({ country: 'Norway' });

    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText('Filled 6 of 10 fields. 3 left for you.');
    expect(await held(job)).toMatchObject({
      previousWorker: 'No',
      firstName: 'Alex',
      lastName: 'Rivera',
      email: 'alex.rivera@example.com',
    });

    // The next step at the same address: the panel reads it without being asked. The resume
    // goes in the box named by its heading.
    await job.getByRole('button', { name: 'Save and Continue' }).click();
    await expect(runStatus(panel)).toHaveText(
      'Ready to fill 1 of 1 field, and add 2 jobs and a school.',
    );
    await panel.getByRole('button', { name: 'Fill it' }).click();
    await expect(runStatus(panel)).toHaveText(/^Filled/);
    expect(await held(job)).toMatchObject({ resume: 'alex-rivera.pdf' });

    await job.getByRole('button', { name: 'Save and Continue' }).click();
    await expect(runStatus(panel)).toHaveText('Nothing here fillfree can fill. 3 left for you.');

    // A list asked as a button, opened on the page from its card, answered with its own choice.
    const card = cardIn(panel);
    await expect(card).toContainText('Are you legally authorized to work in Norway?');
    await card.getByRole('button', { name: 'Show its choices' }).click();
    await card.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(card).toContainText('Will you now or in the future require sponsorship');
    expect(await held(job)).toMatchObject({ authorized: 'Yes' });
    await expect(job.getByRole('button', { name: 'Are you legally authorized' })).toHaveText('Yes');
    expect((await siteSaw(job)).submissions).toBe(0);
  });

  test('fills each job and school added by hand from its own entry in the profile, never the person’s own details', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, WORKDAY);
    await expect(panel.getByRole('button', { name: 'Fill it' })).toBeVisible();
    await job.getByRole('button', { name: 'Save and Continue' }).click();
    await expect(runStatus(panel)).toHaveText(
      'Ready to fill 1 of 1 field, and add 2 jobs and a school.',
    );
    await job.getByRole('button', { name: 'Add Work Experience' }).click();
    await job.getByRole('button', { name: 'Add Work Experience' }).click();
    await job.getByRole('button', { name: 'Add Education' }).click();

    // A run reads the form afresh, so it finds the groups added since the panel looked.
    await panel.getByRole('button', { name: 'Fill it' }).click();
    // The two places are left for the person; the current job's "To", and the other job's "I
    // currently work here", already say what they should by staying empty.
    await expect(runStatus(panel)).toHaveText('Filled 14 of 18 fields. 2 left for you.');

    const state = await held(job);
    expect(state).toMatchObject({
      'jobTitle-1': 'Senior Product Designer',
      'company-1': 'Parcel',
      'jobTitle-2': 'Product Designer',
      'company-2': 'Tessel',
      'roleDescription-2': 'Designed the onboarding flow for new shops',
      'school-1': 'Example State University',
      'fieldOfStudy-1': 'Design',
      // Dates as the form's placeholder writes them; the resume gives years, so January.
      'jobFrom-1': '01/2021',
      'jobFrom-2': '01/2017',
      'jobTo-2': '01/2021',
      'degree-1': "Bachelor's",
      // The job they're in is ticked as current, and has no end.
      'currentJob-1': 'Yes',
    });
    expect(state).not.toHaveProperty('jobTo-1');
    expect(state).not.toHaveProperty('currentJob-2');
    // The resume names no place for either job, and where the person lives isn't a job's.
    expect(state).not.toHaveProperty('jobLocation-1');
    expect(state).not.toHaveProperty('jobLocation-2');
    expect((await siteSaw(job)).submissions).toBe(0);
  });

  test('fills the profile’s work history and education, pressing “Add” for each, and says so first', async ({
    context,
    page,
    extensionId,
  }) => {
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    const { panel, job } = await panelBeside(context, extensionId, WORKDAY);
    await expect(panel.getByRole('button', { name: 'Fill it' })).toBeVisible();
    await job.getByRole('button', { name: 'Save and Continue' }).click();

    // Before "Fill it": what a run adds with the form's own "Add", each in what goes in.
    await expect(runStatus(panel)).toHaveText(
      'Ready to fill 1 of 1 field, and add 2 jobs and a school.',
    );
    await expect(
      panel.getByRole('region', { name: 'What goes in' }).getByRole('listitem'),
    ).toContainText([
      /^Resume\/CV.*alex-rivera\.pdf$/,
      /^Work Experience.*Senior Product Designer, Parcel$/,
      /^Work Experience.*Product Designer, Tessel$/,
      /^Education.*B\.A\. Design, Example State University$/,
    ]);
    await expect(job.getByRole('group')).toHaveCount(0);

    await panel.getByRole('button', { name: 'Fill it' }).click();

    await expect(runStatus(panel)).toHaveText(/^Filled/);
    await expect(job.getByRole('group')).toHaveCount(3);
    expect(await held(job)).toMatchObject({
      resume: 'alex-rivera.pdf',
      'jobTitle-1': 'Senior Product Designer',
      'company-1': 'Parcel',
      'jobTitle-2': 'Product Designer',
      'company-2': 'Tessel',
      'school-1': 'Example State University',
      'fieldOfStudy-1': 'Design',
      // The resume's "B.A." is the list's "Bachelor's".
      'degree-1': "Bachelor's",
    });
    expect((await siteSaw(job)).submissions).toBe(0);
  });
});
