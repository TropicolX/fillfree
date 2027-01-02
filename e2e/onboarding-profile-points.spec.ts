import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { addMissing, changeAnything, giveResume, storedSetting } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * The points of a role, a degree or a project on "check your profile" (SPEC 4.1, step 3:
 * every value read can be changed): its line says how many were read, and its "Edit"
 * opens them, each to change or remove, with "Add a bullet" for one fillfree missed.
 */

/** Alex Rivera's resume read, with whatever `rest` sets on the profile, then the profile step. */
async function checkProfile(page: Page, extensionId: string, rest: object = {}) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page, 'alex-rivera.pdf');
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  const id = summary['profileId'] as string;
  const profile = (await readStore(page, 'fillfree', 'profiles', id)) as Record<string, unknown>;
  await putRecord(page, 'fillfree', 'profiles', { ...profile, ...rest });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await changeAnything(page);
  return id;
}

const read = (page: Page) => page.getByRole('region', { name: 'What fillfree read' });
const points = (page: Page) => page.getByRole('group', { name: 'Bullets' });
const point = (page: Page, n: number) =>
  points(page).getByRole('textbox', { name: `Bullet ${String(n)}`, exact: true });

async function storedPoints(
  page: Page,
  id: string,
  list: 'experience' | 'education' | 'projects' = 'experience',
) {
  const profile = (await readStore(page, 'fillfree', 'profiles', id)) as Record<
    string,
    { highlights: string[] }[]
  >;
  return (profile[list] ?? []).map(({ highlights }) => highlights);
}

test("a role's line counts its points, and its Edit changes, removes and adds them", async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId);
  await expect(read(page)).toContainText('Senior Product Designer, Parcel·2021 to now·2 bullets');
  await read(page).getByRole('button', { name: '1 more' }).click();
  await expect(read(page)).toContainText('Product Designer, Tessel·2017 to 2021·1 bullet');

  const edit = page.getByRole('button', { name: 'Edit Senior Product Designer, Parcel' });
  await edit.click();
  await expect(page.getByLabel('Role', { exact: true })).toBeFocused();
  await expect(point(page, 1)).toHaveValue(
    'Led the checkout redesign, lifting completed orders by 18%',
  );
  await expect(point(page, 2)).toHaveValue('Built the design system the web and app teams share');

  await point(page, 2).fill('Built the design system the web, app and email teams share');
  // Removing one moves focus to the point after it, now in its place.
  await points(page).getByRole('button', { name: 'Remove bullet 1' }).click();
  await expect(point(page, 1)).toBeFocused();
  await expect(point(page, 1)).toHaveValue(
    'Built the design system the web, app and email teams share',
  );
  await expect(points(page).getByRole('textbox')).toHaveCount(1);

  await points(page).getByRole('button', { name: 'Add a bullet' }).click();
  await expect(point(page, 2)).toBeFocused();
  await expect(point(page, 2)).toHaveValue('');
  await page.keyboard.type('Ran the research for the returns flow');
  // A point is one line: Enter keeps the edit, as it does in the editor's other fields.
  await page.keyboard.press('Enter');

  await expect(edit).toBeFocused();
  await expect(read(page)).toContainText('Senior Product Designer, Parcel·2021 to now·2 bullets');
  await expect(read(page).getByText('Saved', { exact: true })).toBeVisible();
  expect(await storedPoints(page, id)).toEqual([
    [
      'Built the design system the web, app and email teams share',
      'Ran the research for the returns flow',
    ],
    ['Designed the onboarding flow for new shops'],
  ]);
});

test('removing the last point moves focus to the one before, and Escape keeps them all', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId);
  const edit = page.getByRole('button', { name: 'Edit Senior Product Designer, Parcel' });
  await edit.click();
  await expect(page.getByLabel('Role', { exact: true })).toBeFocused();

  await points(page).getByRole('button', { name: 'Remove bullet 2' }).click();
  await expect(point(page, 1)).toBeFocused();
  // With none left, "Add a bullet" is where focus can go on from.
  await points(page).getByRole('button', { name: 'Remove bullet 1' }).click();
  await expect(points(page).getByRole('button', { name: 'Add a bullet' })).toBeFocused();
  await expect(points(page).getByRole('textbox')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(edit).toBeFocused();
  await expect(read(page)).toContainText('Senior Product Designer, Parcel·2021 to now·2 bullets');
  await expect(read(page).getByText(/^(Fixed|Saved)$/u)).toHaveCount(0);
  expect((await storedPoints(page, id))[0]).toHaveLength(2);
});

test('a role holds 30 points at most, as a profile does', async ({ page, extensionId }) => {
  const thirty = Array.from({ length: 30 }, (_, index) => `Shipped release ${String(index + 1)}`);
  await checkProfile(page, extensionId, {
    experience: [
      {
        id: 'experience-0',
        title: 'Release Manager',
        company: 'Kumo',
        location: '',
        start: '2020',
        end: null,
        current: true,
        summary: '',
        highlights: thirty,
      },
    ],
  });
  await expect(read(page)).toContainText('Release Manager, Kumo·2020 to now·30 bullets');

  await page.getByRole('button', { name: 'Edit Release Manager, Kumo' }).click();
  // The editor puts focus in its first field a frame after it opens: "Remove" waits for that, or
  // the focus lands after it and leaves the point it should be on.
  await expect(page.getByLabel('Role', { exact: true })).toBeFocused();
  await expect(points(page).getByRole('textbox')).toHaveCount(30);
  await expect(points(page).getByRole('button', { name: 'Add a bullet' })).toHaveCount(0);
  await points(page).getByRole('button', { name: 'Remove bullet 30' }).click();
  await expect(point(page, 29)).toBeFocused();
  await expect(points(page).getByRole('button', { name: 'Add a bullet' })).toBeVisible();
});

test('a role added where fillfree found none takes its points, and a role with none says none', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId, { experience: [] });
  await addMissing(page, 'Add a role');
  await expect(page.getByLabel('Role', { exact: true })).toBeFocused();
  await page.getByLabel('Role', { exact: true }).fill('Product Designer');
  await page.getByLabel('Company', { exact: true }).fill('Kumo');
  await points(page).getByRole('button', { name: 'Add a bullet' }).click();
  await point(page, 1).fill('Designed the onboarding flow for new shops');
  await page.getByRole('button', { name: 'Done' }).click();

  const edit = page.getByRole('button', { name: 'Edit Product Designer, Kumo' });
  await expect(edit).toBeFocused();
  const row = read(page).getByText('Experience · 1', { exact: true }).locator('..');
  await expect(row).toContainText('Product Designer, Kumo·1 bullet');
  expect(await storedPoints(page, id)).toEqual([['Designed the onboarding flow for new shops']]);

  await edit.click();
  await points(page).getByRole('button', { name: 'Remove bullet 1' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(edit).toBeFocused();
  await expect(row).toContainText('Product Designer, Kumo');
  await expect(row).not.toContainText('point');
  expect(await storedPoints(page, id)).toEqual([[]]);
});

test("a degree's and a project's lines count their points, and their Edit opens them", async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId, {
    education: [
      {
        id: 'education-0',
        institution: 'Example State University',
        degree: 'B.A.',
        field: 'Design',
        start: '2010',
        end: '2014',
        grade: '',
        highlights: ['Wrote the thesis on tide tables', 'Ran the student design society'],
      },
    ],
    projects: [
      {
        id: 'project-0',
        name: 'Atlas',
        url: '',
        summary: '',
        highlights: ['Drew the maps for six harbours'],
        start: null,
        end: null,
      },
    ],
  });
  await expect(read(page)).toContainText(
    'B.A. Design, Example State University·2010 to 2014·2 bullets',
  );
  await expect(read(page)).toContainText('Atlas·1 bullet');

  const degree = page.getByRole('button', { name: 'Edit B.A. Design, Example State University' });
  await degree.click();
  await expect(page.getByLabel('Degree', { exact: true })).toBeFocused();
  await expect(point(page, 1)).toHaveValue('Wrote the thesis on tide tables');
  await points(page).getByRole('button', { name: 'Remove bullet 1' }).click();
  await expect(point(page, 1)).toBeFocused();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(degree).toBeFocused();
  await expect(read(page)).toContainText(
    'B.A. Design, Example State University·2010 to 2014·1 bullet',
  );
  expect(await storedPoints(page, id, 'education')).toEqual([['Ran the student design society']]);

  const project = page.getByRole('button', { name: 'Edit Atlas' });
  await project.click();
  await expect(page.getByLabel('Project', { exact: true })).toBeFocused();
  await expect(point(page, 1)).toHaveValue('Drew the maps for six harbours');
  await points(page).getByRole('button', { name: 'Add a bullet' }).click();
  await expect(point(page, 2)).toBeFocused();
  await page.keyboard.type('Printed them for the ferry office');
  await page.keyboard.press('Enter');
  await expect(project).toBeFocused();
  await expect(read(page)).toContainText('Atlas·2 bullets');
  expect(await storedPoints(page, id, 'projects')).toEqual([
    ['Drew the maps for six harbours', 'Printed them for the ferry office'],
  ]);
});

test('a project added where fillfree found none takes its points', async ({
  page,
  extensionId,
}) => {
  const id = await checkProfile(page, extensionId, { projects: [] });
  await addMissing(page, 'Add a project');
  await expect(page.getByLabel('Project', { exact: true })).toBeFocused();
  await page.getByLabel('Project', { exact: true }).fill('Tide Tables');
  await points(page).getByRole('button', { name: 'Add a bullet' }).click();
  await point(page, 1).fill('Built the tables for three ports');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('button', { name: 'Edit Tide Tables' })).toBeFocused();
  await expect(read(page)).toContainText('Tide Tables·1 bullet');
  expect(await storedPoints(page, id, 'projects')).toEqual([['Built the tables for three ports']]);
});
