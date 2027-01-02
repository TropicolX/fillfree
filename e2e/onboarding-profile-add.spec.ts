import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  addMissing,
  changeAnything,
  giveResume,
  missingAdd,
  missingOffered,
  storedSetting,
} from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * Adding what fillfree found none of on "check your profile" (SPEC 4.1): one "Not found" row,
 * naming them in a quiet line, with one "Add" whose menu opens each one's editor in place, empty.
 */

/**
 * Alex Rivera's resume read, less its headline and summary, whatever of its contact details
 * `contact` empties and whatever else `rest` sets, then the profile step. He has no projects,
 * certifications or languages.
 */
async function checkProfile(
  page: Page,
  extensionId: string,
  contact: object = {},
  rest: object = {},
) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page, 'alex-rivera.pdf');
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  const id = summary['profileId'] as string;
  const profile = (await readStore(page, 'fillfree', 'profiles', id)) as Record<string, unknown>;
  await putRecord(page, 'fillfree', 'profiles', {
    ...profile,
    headline: '',
    summary: '',
    ...rest,
    contact: { ...(profile['contact'] as object), ...contact },
  });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await changeAnything(page);
  return id;
}

const read = (page: Page) => page.getByRole('region', { name: 'What fillfree read' });

test('“Not found” names what’s missing in one quiet line, with one “Add”', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);
  const missing = read(page).getByText('Not found', { exact: true }).locator('..');
  const line = missing.getByText(
    'A headline, a summary, a project, a certification, and a language',
    { exact: true },
  );
  await expect(line).toBeVisible();
  await expect(missing.getByRole('button')).toHaveText(['Add']);
  // Quiet: the muted ink, not five links in the links' blue.
  expect(await line.evaluate((element) => getComputedStyle(element).color)).toBe(
    'rgb(91, 95, 122)',
  );
});

test('adds a headline fillfree found none of, in place, and says it was added', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId);
  expect(await missingOffered(page)).toEqual([
    'Add a headline',
    'Add a summary',
    'Add a project',
    'Add a certification',
    'Add a language',
  ]);

  await addMissing(page, 'Add a headline');
  const headline = page.getByLabel('Headline', { exact: true });
  await expect(headline).toBeFocused();
  await expect(headline).toHaveValue('');
  await headline.fill('Product designer for clinic tools');
  await page.getByRole('button', { name: 'Done' }).click();

  // Its own row shows it, marked "Added", with focus on its "Edit"; "Not found" names the rest.
  await expect(page.getByRole('button', { name: 'Edit headline' })).toBeFocused();
  const row = read(page).getByText('Headline', { exact: true }).locator('..');
  await expect(row).toContainText('Product designer for clinic tools');
  await expect(row).toContainText('Added');
  expect(await missingOffered(page)).toEqual([
    'Add a summary',
    'Add a project',
    'Add a certification',
    'Add a language',
  ]);
  expect(await readStore(page, 'fillfree', 'profiles', id)).toMatchObject({
    headline: 'Product designer for clinic tools',
  });
});

test('an add left unkept adds nothing, and gives focus back to its "Add"', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId);

  await addMissing(page, 'Add a summary');
  await expect(page.getByLabel('Summary', { exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(missingAdd(page)).toBeFocused();

  // Done with nothing written adds nothing either.
  await addMissing(page, 'Add a summary');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(missingAdd(page)).toBeFocused();
  expect(await readStore(page, 'fillfree', 'profiles', id)).toMatchObject({ summary: '' });
});

test('adds a phone and where they live, each with its own fields, back to the contact line', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId, {
    phone: '',
    location: { city: '', region: '', country: '' },
  });
  expect(await missingOffered(page)).toEqual([
    'Add a phone',
    'Add where you live',
    'Add a headline',
    'Add a summary',
    'Add a project',
    'Add a certification',
    'Add a language',
  ]);

  // Left unkept, focus goes back to the "Add" that opened it, not to the contact line's "Edit",
  // which a kept phone joins.
  await addMissing(page, 'Add a phone');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(missingAdd(page)).toBeFocused();

  await addMissing(page, 'Add a phone');
  // Only the phone's field, not the whole contact line's.
  await expect(page.getByLabel('Phone', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
  await page.getByLabel('Phone', { exact: true }).fill('+1 555 0100 300');
  await page.keyboard.press('Enter');

  // It joins the contact line, marked "Added", and focus goes to that line's "Edit".
  await expect(page.getByRole('button', { name: 'Edit contact details' })).toBeFocused();
  // The contact line's row, first: an add's editor below is labelled for the row it joins too.
  const contact = read(page).getByText('Contact', { exact: true }).first().locator('..');
  await expect(contact).toContainText('+1 555 0100 300');
  await expect(contact).toContainText('Added');

  await addMissing(page, 'Add where you live');
  await expect(page.getByLabel('City', { exact: true })).toBeFocused();
  await page.getByLabel('City', { exact: true }).fill('Kumasi');
  await page.getByLabel('Country', { exact: true }).fill('Ghana');
  await page.keyboard.press('Enter');
  await expect(contact).toContainText('Kumasi, Ghana');
  expect(await missingOffered(page)).toEqual([
    'Add a headline',
    'Add a summary',
    'Add a project',
    'Add a certification',
    'Add a language',
  ]);
  expect(await readStore(page, 'fillfree', 'profiles', id)).toMatchObject({
    contact: { phone: '+1 555 0100 300', location: { city: 'Kumasi', country: 'Ghana' } },
  });
});

test('adds a language and a link where the lists had none, each a line of its own', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId, {}, { links: [] });

  await addMissing(page, 'Add a language');
  await expect(page.getByLabel('Language', { exact: true })).toBeFocused();
  // A language has to have a name, as one edited does.
  await page.keyboard.press('Enter');
  await expect(page.getByText('Write the language.')).toBeVisible();
  await page.getByLabel('Language', { exact: true }).fill('Swahili');
  await page.keyboard.press('Enter');

  // Its row shows it with "Added", and focus goes to its own "Edit".
  await expect(page.getByRole('button', { name: 'Edit Swahili' })).toBeFocused();
  const languages = read(page).getByText('Languages · 1', { exact: true }).locator('..');
  await expect(languages).toContainText('Added');

  await addMissing(page, 'Add a link');
  await page.getByLabel('Link', { exact: true }).fill('github.com/alex-rivera-example');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('button', { name: 'Edit github.com/alex-rivera-example' }),
  ).toBeFocused();
  expect(await missingOffered(page)).toEqual([
    'Add a headline',
    'Add a summary',
    'Add a project',
    'Add a certification',
  ]);
  expect(await readStore(page, 'fillfree', 'profiles', id)).toMatchObject({
    languages: [{ id: expect.stringMatching(/^language-/), name: 'Swahili' }],
    links: [
      {
        id: expect.stringMatching(/^link-/),
        url: 'github.com/alex-rivera-example',
        kind: 'github',
      },
    ],
  });
});

test('a removed entry’s “Undo” goes once another is added, as that’s something else, and the new one is kept', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId);
  const add = async (name: string) => {
    await addMissing(page, 'Add a project');
    await page.getByLabel('Project', { exact: true }).fill(name);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: `Edit ${name}` })).toBeFocused();
  };
  await add('Tide Tables');
  await page.getByRole('button', { name: 'Edit Tide Tables' }).click();
  await page.getByRole('button', { name: 'Remove this project' }).click();
  const toasts = page.getByRole('region', { name: 'notifications' });
  await expect(toasts.getByText('Removed Tide Tables.')).toBeVisible();

  // The toast is about the removal: an "Undo" beside the new entry would read as undoing the add
  // (DESIGN.md section 6, "Toasts"). Undone straight after, it's back: the edit spec's.
  await add('Moon Charts');
  await expect(toasts.getByText('Removed Tide Tables.')).toHaveCount(0);
  const stored = (await readStore(page, 'fillfree', 'profiles', id)) as {
    projects: { name: string }[];
  };
  expect(stored.projects.map(({ name }) => name)).toEqual(['Moon Charts']);
});

test('adds a role where fillfree found none, with its dates, as a line of its own', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId, {}, { experience: [] });

  await addMissing(page, 'Add a role');
  await expect(page.getByLabel('Role', { exact: true })).toBeFocused();
  // Dates alone name nothing, so they aren't kept, or lost: the editor asks.
  await page.getByLabel('From', { exact: true }).fill('2021');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Write the role or the company.')).toBeVisible();
  await expect(page.getByLabel('Role', { exact: true })).toBeFocused();
  await page.getByLabel('Role', { exact: true }).fill('Product Designer');
  await page.getByLabel('Company', { exact: true }).fill('Kumo');
  await page.getByLabel('From', { exact: true }).fill('2021');
  const still = page.getByRole('checkbox', { name: 'I still work here' });
  await still.focus();
  await page.keyboard.press('Space');
  await expect(still).toBeChecked();
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('button', { name: 'Edit Product Designer, Kumo' })).toBeFocused();
  const row = read(page).getByText('Experience · 1', { exact: true }).locator('..');
  await expect(row).toContainText('Product Designer, Kumo');
  await expect(row).toContainText('2021 to now');
  await expect(row).toContainText('Added');
  expect(await missingOffered(page)).not.toContain('Add a role');
  expect(await readStore(page, 'fillfree', 'profiles', id)).toMatchObject({
    experience: [{ title: 'Product Designer', company: 'Kumo', start: '2021', current: true }],
  });
});

test('adds skills where fillfree found none, a few at once', async ({ page, extensionId }) => {
  const id = await checkProfile(page, extensionId, {}, { skills: [] });

  await addMissing(page, 'Add skills');
  const skills = page.getByLabel('Skills, with commas between', { exact: true });
  await expect(skills).toBeFocused();
  // Commas alone add nothing, so the editor says so and stays open.
  await skills.fill(', ,');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Write a skill, or a few with commas between.')).toBeVisible();
  await skills.fill('Sculpting, rigging, retopology');
  await page.getByRole('button', { name: 'Done' }).click();

  // They're the skills row's chips, the row marked "Added", with focus on its "Edit".
  await expect(page.getByRole('button', { name: 'Edit skills' })).toBeFocused();
  const row = read(page).getByText('Skills · 3', { exact: true }).locator('..');
  await expect(row).toContainText('Added');
  expect(await missingOffered(page)).not.toContain('Add skills');
  const stored = (await readStore(page, 'fillfree', 'profiles', id)) as {
    skills: { name: string }[];
  };
  expect(stored.skills.map(({ name }) => name)).toEqual(['Sculpting', 'rigging', 'retopology']);
});

test('adds a project with its link, dates and description, and asks for a link that is one', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId);

  await addMissing(page, 'Add a project');
  await expect(page.getByLabel('Project', { exact: true })).toBeFocused();
  await page.getByLabel('Project', { exact: true }).fill('Tide Tables');
  const link = page.getByLabel('Link', { exact: true });
  await link.fill('tide tables');
  await page.getByLabel('From', { exact: true }).fill('2009');
  await page.getByLabel('To', { exact: true }).fill('Jun 2010');
  await page.getByLabel('Description', { exact: true }).fill('Tables for three ports');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Write a web address, like example.com/ada.')).toBeVisible();
  await expect(link).toBeFocused();

  await link.fill('tides.example.com');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Edit Tide Tables' })).toBeFocused();
  const stored = (await readStore(page, 'fillfree', 'profiles', id)) as { projects: unknown[] };
  expect(stored.projects).toMatchObject([
    {
      name: 'Tide Tables',
      url: 'tides.example.com',
      start: '2009',
      end: '2010-06',
      summary: 'Tables for three ports',
    },
  ]);
});

test('adds a certification with its details and a language with its level', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId);

  await addMissing(page, 'Add a certification');
  await expect(page.getByLabel('Certification', { exact: true })).toBeFocused();
  await page.getByLabel('Certification', { exact: true }).fill('Harbour Pilot Licence');
  await page.getByLabel('Issuer', { exact: true }).fill('Example Maritime Board');
  const date = page.getByLabel('Date', { exact: true });
  await date.fill('sometime');
  await page.getByLabel('Credential ID', { exact: true }).fill('HP-1234');
  await page.getByLabel('Link', { exact: true }).fill('licences.example.com/hp-1234');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(
    page.getByText('Write a year, like 2019, or a month and year, like Apr 2019.'),
  ).toBeVisible();
  await expect(date).toBeFocused();
  await date.fill('Apr 2008');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Edit Harbour Pilot Licence' })).toBeFocused();

  await addMissing(page, 'Add a language');
  // The editor puts focus in its first field a frame after it opens; typing waits for that, or
  // the focus can land mid-way and take what's typed for "Level".
  await expect(page.getByLabel('Language', { exact: true })).toBeFocused();
  await page.getByLabel('Language', { exact: true }).fill('Igbo');
  await page.getByLabel('Level', { exact: true }).fill('Conversational');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Edit Igbo' })).toBeFocused();

  expect(await readStore(page, 'fillfree', 'profiles', id)).toMatchObject({
    certifications: [
      {
        name: 'Harbour Pilot Licence',
        issuer: 'Example Maritime Board',
        date: '2008-04',
        credentialId: 'HP-1234',
        url: 'licences.example.com/hp-1234',
      },
    ],
    languages: [{ name: 'Igbo', proficiency: 'Conversational' }],
  });
});
