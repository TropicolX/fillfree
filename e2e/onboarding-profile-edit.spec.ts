import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { changeAnything, giveResume, putSetting, storedSetting } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * Editing any line on "check your profile" (SPEC 4.1, step 3): a line fillfree
 * doesn't doubt ends with "Edit", which opens every field on it in place, whether code or an AI
 * read it. A doubted line keeps its "Fix" until it's fixed.
 */

/**
 * A resume read (Alex Rivera's unless named), with `doubts` as fillfree's, then the profile step
 * with all of the profile open to change.
 */
async function checkProfile(
  page: Page,
  extensionId: string,
  doubts: unknown[] = [],
  resume = 'alex-rivera.pdf',
) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page, resume);
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  await putSetting(page, 'resumeImport', { ...summary, unsure: doubts });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await changeAnything(page);
  return summary['profileId'] as string;
}

const read = (page: Page) => page.getByRole('region', { name: 'What fillfree read' });

test('edits a line fillfree had no doubt about: every field, kept, marked, focus back', async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');

  const edit = page.getByRole('button', { name: 'Edit Senior Product Designer, Parcel' });
  await edit.click();
  await expect(page.getByLabel('Role')).toBeFocused();
  await expect(page.getByLabel('Role')).toHaveValue('Senior Product Designer');
  await expect(page.getByLabel('From')).toHaveValue('2021');
  await expect(page.getByRole('checkbox', { name: 'I still work here' })).toBeChecked();
  await page.getByLabel('Company').fill('Parcel Labs');
  await page.getByRole('button', { name: 'Done' }).click();

  const edited = page.getByRole('button', { name: 'Edit Senior Product Designer, Parcel Labs' });
  await expect(edited).toBeFocused();
  await expect(read(page)).toContainText('Senior Product Designer, Parcel Labs');
  await expect(read(page).getByText('Saved', { exact: true })).toBeVisible();
  // An edit isn't a doubt, and there's still nothing to check.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing left to check.');
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    experience: [{ title: 'Senior Product Designer', company: 'Parcel Labs', current: true }, {}],
  });
});

test("edits a role's location and description, and a degree's grade", async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId);

  const role = page.getByRole('button', { name: 'Edit Senior Product Designer, Parcel' });
  await role.click();
  await expect(page.getByLabel('Role', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Location', { exact: true })).toHaveValue('');
  await page.getByLabel('Location', { exact: true }).fill('Portland, OR');
  await page.getByLabel('Description', { exact: true }).fill('With the checkout team');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(role).toBeFocused();

  const degree = page.getByRole('button', { name: 'Edit B.A. Design, Example State University' });
  await degree.click();
  await expect(page.getByLabel('Degree', { exact: true })).toBeFocused();
  await page.getByLabel('Grade', { exact: true }).fill('First Class');
  await page.keyboard.press('Enter');
  await expect(degree).toBeFocused();
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    experience: [{ location: 'Portland, OR', summary: 'With the checkout team' }, {}],
    education: [{ grade: 'First Class' }],
  });
});

test("edits the contact line, and says when an email isn't one", async ({ page, extensionId }) => {
  const profileId = await checkProfile(page, extensionId);

  await page.getByRole('button', { name: 'Edit contact details' }).click();
  // The editor puts focus in its first field a frame after it opens; typing waits for that.
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  for (const label of ['Name', 'Email', 'Phone', 'City', 'Region', 'Country']) {
    await expect(page.getByLabel(label, { exact: true })).toBeVisible();
  }
  const email = page.getByLabel('Email', { exact: true });
  await email.fill('alex at example');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Write an email address, like ada@example.com.')).toBeVisible();
  await expect(email).toBeFocused();

  await email.fill('alex.r@example.com');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Edit contact details' })).toBeFocused();
  await expect(read(page)).toContainText('alex.r@example.com');
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    contact: { fullName: 'Alex Rivera', email: 'alex.r@example.com' },
  });
});

test('an edit left with Escape, or done with nothing changed, changes and marks nothing', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);
  const edit = page.getByRole('button', { name: 'Edit B.A. Design, Example State University' });

  await edit.click();
  const degree = page.getByLabel('Degree');
  await expect(degree).toBeFocused();
  await degree.fill('M.A.');
  await page.keyboard.press('Escape');
  await expect(edit).toBeFocused();

  await edit.click();
  // The editor puts focus in its first field a frame after it opens; typing waits for that, or
  // the focus can land mid-way and take what's typed for "From".
  await expect(degree).toBeFocused();
  await expect(degree).toHaveValue('B.A.');
  // What's kept would be the same: spaces around a value are left out when it's kept.
  await degree.fill('B.A. ');
  await page.getByLabel('From').fill(' 2010');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(edit).toBeFocused();
  await expect(read(page).getByText(/^(Fixed|Saved)$/u)).toHaveCount(0);
});

test('a doubted line has its "Fix", and once fixed, its "Edit"', async ({ page, extensionId }) => {
  await checkProfile(page, extensionId, [
    { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
  ]);
  const editTessel = page.getByRole('button', { name: 'Edit Product Designer, Tessel' });
  await expect(editTessel).toHaveCount(0);

  await page.getByRole('button', { name: 'Fix', exact: true }).click();
  await expect(page.getByLabel('From')).toBeFocused();
  await page.getByLabel('To').fill('2020');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing left to check.');
  await expect(editTessel).toBeVisible();
});

test("edits a link, says when it isn't a web address, and reads its kind again", async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId);

  await page.getByRole('button', { name: 'Edit linkedin.com/in/alex-rivera-example' }).click();
  const link = page.getByLabel('Link', { exact: true });
  await expect(link).toBeFocused();
  await expect(link).toHaveValue('linkedin.com/in/alex-rivera-example');
  await link.fill('alex rivera');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Write a web address, like example.com/ada.')).toBeVisible();
  await expect(link).toBeFocused();

  await link.fill('github.com/alex-rivera-example');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(
    page.getByRole('button', { name: 'Edit github.com/alex-rivera-example' }),
  ).toBeFocused();
  await expect(read(page).getByText('Saved', { exact: true })).toBeVisible();
  // A GitHub address is a GitHub link now, for the form field that asks for one.
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    links: [{ kind: 'github', url: 'github.com/alex-rivera-example' }],
  });
});

test('an edit of a line fillfree had no doubt about keeps its place, with no highlight', async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId);
  // A headline as if the resume had one, which fillfree doesn't doubt.
  const profile = (await readStore(page, 'fillfree', 'profiles', profileId)) as Record<
    string,
    unknown
  >;
  await putRecord(page, 'fillfree', 'profiles', {
    ...profile,
    headline: 'Product designer for clinic tools',
  });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await changeAnything(page);
  await page.evaluate(() => document.fonts.ready);
  const before = await read(page)
    .getByText('Product designer for clinic tools', { exact: true })
    .boundingBox();

  await page.getByRole('button', { name: 'Edit headline' }).click();
  await page.getByLabel('Headline', { exact: true }).fill('Product designer for rural clinics');
  await page.getByRole('button', { name: 'Done' }).click();

  // No highlight's room, and no highlight wiping away: it never had one.
  const after = read(page).getByText('Product designer for rural clinics', { exact: true });
  await expect(after).toBeVisible();
  expect((await after.getAttribute('class')) ?? '').not.toMatch(/clear/);
  expect((await after.boundingBox())?.x).toBe(before?.x);
});

test("a fixed doubt keeps its place when it's edited again", async ({ page, extensionId }) => {
  // A headline fillfree doubts: its "Fix" and its line's "Edit" open the same field.
  const profileId = await checkProfile(page, extensionId, [
    { field: 'headline', reason: 'It may be a label' },
  ]);
  const profile = (await readStore(page, 'fillfree', 'profiles', profileId)) as Record<
    string,
    unknown
  >;
  await putRecord(page, 'fillfree', 'profiles', { ...profile, headline: 'OPEN TO WORK' });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await changeAnything(page);
  await page.evaluate(() => document.fonts.ready);
  await read(page).getByRole('button', { name: 'Fix', exact: true }).click();
  await page.getByLabel('Headline', { exact: true }).fill('Product designer for clinic tools');
  await page.keyboard.press('Enter');
  const fixed = read(page).getByText('Product designer for clinic tools', { exact: true });
  await expect(fixed).toBeVisible();
  const before = await fixed.boundingBox();

  await page.getByRole('button', { name: 'Edit headline' }).click();
  await page.getByLabel('Headline', { exact: true }).fill('Product designer for rural clinics');
  await page.getByRole('button', { name: 'Done' }).click();
  const edited = read(page).getByText('Product designer for rural clinics', { exact: true });
  await expect(edited).toBeVisible();
  expect((await edited.boundingBox())?.x).toBe(before?.x);
});

test('edits a language folded under "1 more", which stays in view once edited', async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId, [], 'sam-okoro.pdf');
  const languages = read(page).getByText('Languages · 2').locator('..');
  const more = languages.getByRole('button', { name: '1 more' });

  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await languages.getByRole('button', { name: 'Show fewer' }).click();
  await expect(page.getByRole('button', { name: 'Edit Yoruba' })).toBeHidden();
  await more.click();
  await page.getByRole('button', { name: 'Edit Yoruba' }).click();
  const language = page.getByLabel('Language', { exact: true });
  await expect(language).toBeFocused();
  await expect(language).toHaveValue('Yoruba');
  await language.fill('Igbo');
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('button', { name: 'Edit Igbo' })).toBeFocused();
  // Fixed, it stays in view after the first, so the row has nothing left to fold.
  await expect(languages.getByRole('button', { name: /^(Show fewer|\d+ more)$/u })).toHaveCount(0);
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    languages: [{ name: 'English' }, { name: 'Igbo' }],
  });
});

test("removes a line that isn't the person's, says so, and puts it back with Undo", async ({
  page,
  extensionId,
}) => {
  const profileId = await checkProfile(page, extensionId, [], 'sam-okoro.pdf');
  const languages = read(page).getByText('Languages · 2').locator('..');
  await languages.getByRole('button', { name: '1 more' }).click();
  await page.getByRole('button', { name: 'Edit Yoruba' }).click();
  await expect(page.getByLabel('Language', { exact: true })).toBeFocused();

  await page.getByRole('button', { name: 'Remove this language' }).click();
  const toasts = page.getByRole('region', { name: 'notifications' });
  await expect(toasts.getByText('Removed Yoruba.')).toBeVisible();
  await expect(read(page)).toContainText('Languages · 1');
  // Focus goes to the line beside it.
  await expect(page.getByRole('button', { name: 'Edit English' })).toBeFocused();
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    languages: [{ name: 'English' }],
  });

  // However slow the machine, "Undo" leaves focus on the line it restores. Slowed down like this,
  // the toast region's own focus restore can land after fillfree's.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
  await toasts.getByRole('button', { name: 'Undo' }).click();
  await expect(read(page)).toContainText('Languages · 2');
  await expect(page.getByRole('button', { name: 'Edit Yoruba' })).toBeFocused();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    languages: [{ name: 'English' }, { name: 'Yoruba' }],
  });
});

test('removes a role, and the row counts one fewer', async ({ page, extensionId }) => {
  const profileId = await checkProfile(page, extensionId);
  await read(page).getByRole('button', { name: '1 more' }).click();
  await page.getByRole('button', { name: 'Edit Product Designer, Tessel' }).click();
  await expect(page.getByLabel('Role')).toBeFocused();

  await page.getByRole('button', { name: 'Remove this role' }).click();
  await expect(read(page)).toContainText('Experience · 1');
  await expect(read(page)).not.toContainText('Tessel');
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({
    experience: [{ company: 'Parcel' }],
  });
});
