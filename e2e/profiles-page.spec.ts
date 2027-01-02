import { expect, test } from './fixtures';
import { bankShelf, giveResume, keptFiles, putSetting, storedSetting } from './onboarding-steps';
import { GREENHOUSE, panelBeside, runStatus, siteSaw } from './sites';
import { putRecord, readStore } from './storage';

/*
 * The Profiles page over what fillfree keeps (SPEC 4.2): the profile the resume was read into,
 * changed in place and kept for the next visit and the next form, and a way to a resume where none
 * was read, through setup's resume and "check your profile" and back.
 */

test('shows the profile the resume was read into, and keeps a fix there', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page);
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  const doubt = { field: 'contact.fullName', reason: 'Changed from all capitals' };
  await putSetting(page, 'resumeImport', { ...summary, unsure: [doubt] });

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await expect(page.getByText('1 to check.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Fix', exact: true }).click();
  await page.getByLabel('Name').fill('Alex Q. Rivera');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('8 of 13 filled in.', { exact: true })).toBeVisible();
  await expect(page.getByText('on the highlighter', { exact: false })).toHaveCount(0);

  expect(await storedSetting(page, 'resumeImport')).toMatchObject({ unsure: [] });
  expect(
    await readStore(page, 'fillfree', 'profiles', summary['profileId'] as string),
  ).toMatchObject({ contact: { fullName: 'Alex Q. Rivera' } });
  await page.reload();
  await expect(page.getByText('Alex Q. Rivera')).toBeVisible();
});

test('with no resume read, takes one through setup’s resume and check, then back', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  // Setup was left at its practice run, where it's to stay.
  await putSetting(page, 'onboardingStep', 'practice');
  await expect(page.getByText('no profile yet.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add your resume' }).click();
  await expect(page).toHaveURL(
    `chrome-extension://${extensionId}/onboarding.html?from=profiles#/resume`,
  );
  await expect(page.getByRole('button', { name: 'Back to profiles' })).toBeVisible();

  await giveResume(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await expect(page.getByText('Alex Rivera', { exact: false }).first()).toBeVisible();
  expect(await storedSetting(page, 'onboardingStep')).toBe('practice');
});

test('a change made here is what the next form is filled with', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await page.getByRole('button', { name: 'Edit contact details' }).click();
  // The editor puts focus in its first field a frame after it opens: typing in another before
  // then can land in that one.
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.getByLabel('Email').fill('alex.r@example.org');
  await page.getByRole('button', { name: 'Done' }).click();
  // In the profile, not "On a form" beside it, which has it too.
  const profile = page.getByRole('region', { name: 'What fillfree read' });
  await expect(profile.getByText('alex.r@example.org')).toBeVisible();
  await page.getByRole('button', { name: /^Edit linkedin\.com/u }).click();
  await page.getByLabel('Link').fill('https://www.linkedin.com/in/alex-rivera-harbour');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(profile.getByText('linkedin.com/in/alex-rivera-harbour')).toBeVisible();

  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText('Filled 7 of 16 fields. 9 left for you.');
  const saw = await siteSaw(job);
  expect(saw.state['email']).toBe('alex.r@example.org');
  expect(saw.state['question_4101']).toContain('linkedin.com/in/alex-rivera-harbour');
  expect(saw.submissions).toBe(0);
});

test('another profile, chosen and put in use here, is what the next form is filled with', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };
  const read = (await readStore(page, 'fillfree', 'profiles', profileId)) as {
    createdAt: number;
    contact: Record<string, unknown>;
  };
  await putRecord(page, 'fillfree', 'profiles', {
    ...read,
    id: 'profile-for-pilotage',
    createdAt: read.createdAt + 1,
    name: 'Pilotage roles',
    contact: { ...read.contact, email: 'alex.pilot@example.org' },
  });

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await page.getByRole('button', { name: /\bProfile\b/u }).click();
  await page.getByRole('option', { name: 'Pilotage roles' }).click();
  const profile = page.getByRole('region', { name: 'What fillfree read' });
  await expect(profile.getByText('alex.pilot@example.org')).toBeVisible();
  await page.getByRole('button', { name: 'Use this one instead' }).click();
  await expect(page.getByText('Forms get this one.')).toBeVisible();
  expect(await storedSetting(page, 'profileInUse')).toBe('profile-for-pilotage');

  const { panel, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await panel.getByRole('button', { name: 'Fill it' }).click();
  // A resume file is kept for the profile it was read into, and none was for this one, so the
  // form's resume is left for them: one field fewer than the first profile fills.
  await expect(runStatus(panel)).toHaveText('Filled 6 of 16 fields. 10 left for you.');
  expect((await siteSaw(job)).state['email']).toBe('alex.pilot@example.org');
});

test('a visit from Profiles leads back there unread, from the top bar, the one way back', async ({
  page,
  extensionId,
}) => {
  const resume = `chrome-extension://${extensionId}/onboarding.html?from=profiles#/resume`;
  const profiles = `chrome-extension://${extensionId}/dashboard.html#/profiles`;
  await page.goto(resume);
  await page.getByRole('button', { name: 'Back to profiles' }).click();
  await expect(page).toHaveURL(profiles);
  await page.goto(resume);
  // No second way out under the box, as in setup, where it goes on without a resume.
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('button', { name: /^Go on without/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Skip for now' })).toHaveCount(0);
});

test('a visit from Profiles to “check your profile” with no resume read leads back there, with nothing marked done', async ({
  page,
  extensionId,
}) => {
  // As "type the basics", or "Continue" pressed while the file is still being read, reach it.
  const check = `chrome-extension://${extensionId}/onboarding.html?from=profiles#/profile`;
  const profiles = `chrome-extension://${extensionId}/dashboard.html#/profiles`;
  await page.goto(check);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('no details yet.');
  const bar = page.getByRole('banner');
  await bar.getByRole('button', { name: 'Back to profiles' }).click();
  await expect(page).toHaveURL(profiles);

  await page.goto(check);
  await page.getByRole('main').getByRole('button', { name: 'Back to profiles' }).click();
  await expect(page).toHaveURL(profiles);
  expect((await storedSetting(page, 'onboardingDone')) ?? []).not.toContain('profile');
});

test('with another profile kept, the side panel says which one it fills from', async ({
  context,
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };
  const read = (await readStore(page, 'fillfree', 'profiles', profileId)) as {
    createdAt: number;
    name: string;
  };

  const { panel } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(runStatus(panel)).toHaveText('Ready to fill 7 of 16 fields.');

  await putRecord(page, 'fillfree', 'profiles', {
    ...read,
    id: 'profile-for-pilotage',
    createdAt: read.createdAt + 1,
    name: 'Pilotage roles',
  });
  await panel.reload();
  await expect(runStatus(panel)).toHaveText(`Ready to fill 7 of 16 fields from ${read.name}.`);
});

test('a profile renamed here keeps its new name', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };
  const read = (await readStore(page, 'fillfree', 'profiles', profileId)) as { createdAt: number };
  await putRecord(page, 'fillfree', 'profiles', {
    ...read,
    id: 'profile-for-pilotage',
    createdAt: read.createdAt + 1,
    name: 'Pilotage roles',
  });

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await page.getByRole('button', { name: /\bProfile\b/u }).click();
  await page.getByRole('option', { name: 'Pilotage roles' }).click();
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  const name = page.getByRole('dialog', { name: 'Rename profile' }).getByLabel('Name');
  await expect(name).toBeFocused();
  await name.fill('Harbour pilot roles');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /\bProfile\b/u })).toContainText(
    'Harbour pilot roles',
  );

  expect(await readStore(page, 'fillfree', 'profiles', 'profile-for-pilotage')).toMatchObject({
    name: 'Harbour pilot roles',
  });
  await page.reload();
  await page.getByRole('button', { name: /\bProfile\b/u }).click();
  await expect(page.getByRole('option', { name: 'Harbour pilot roles' })).toBeVisible();
});

test('a profile deleted here goes from what fillfree keeps, and Undo puts it back', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };
  const read = (await readStore(page, 'fillfree', 'profiles', profileId)) as { createdAt: number };
  await putRecord(page, 'fillfree', 'profiles', {
    ...read,
    id: 'profile-for-pilotage',
    createdAt: read.createdAt + 1,
    name: 'Pilotage roles',
  });

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  // The one forms get: forms get the other once it's gone.
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Profile deleted. Forms get Pilotage roles now.')).toBeVisible();
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toBeUndefined();
  expect(await storedSetting(page, 'profileInUse')).toBe('profile-for-pilotage');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Forms get this one.')).toBeVisible();
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toMatchObject({ id: profileId });
  expect(await storedSetting(page, 'profileInUse')).toBe(profileId);

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Profile deleted.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /\bProfile\b/u })).toHaveCount(0);
  expect(await readStore(page, 'fillfree', 'profiles', profileId)).toBeUndefined();
});

test('a profile made here copies the one shown, its resume and a new answer of its own', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };
  const read = (await readStore(page, 'fillfree', 'profiles', profileId)) as { contact: unknown };
  // What she's looking for under it, as setup's practice run keeps it.
  await putRecord(page, 'fillfree', 'bank', {
    id: 'what-she-wants-next',
    createdAt: 1,
    updatedAt: 1,
    shelf: 'why',
    jobId: null,
    profileId,
    label: 'What I want next',
    questionKinds: ['what you want next'],
    words: 'A pilotage post on a busy estuary.',
    taps: [],
    source: 'typed',
  });

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await page.getByRole('button', { name: 'New profile' }).click();
  const dialog = page.getByRole('dialog', { name: 'New profile' });
  await expect(dialog.getByText('“A pilotage post on a busy estuary.”')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Harbour operations');
  await dialog.getByText('Write a new one').click();
  await dialog
    .getByRole('textbox', { name: 'Your answer for this profile' })
    .fill('Running the day shifts at a small port.');
  await dialog.getByRole('button', { name: 'Make profile' }).click();

  await expect(page.getByRole('button', { name: /\bProfile\b/u })).toContainText(
    'Harbour operations',
  );
  expect(await storedSetting(page, 'profileInUse')).toBe(profileId);
  const ids = (await readStore(page, 'fillfree', 'profiles')) as string[];
  const madeId = ids.find((id) => id !== profileId) ?? '';
  expect(await readStore(page, 'fillfree', 'profiles', madeId)).toMatchObject({
    name: 'Harbour operations',
    contact: read.contact,
  });
  const [kept] = await keptFiles(page);
  expect(await keptFiles(page)).toEqual([kept, kept]);
  expect(await bankShelf(page, 'why')).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ profileId, words: 'A pilotage post on a busy estuary.' }),
      expect.objectContaining({
        profileId: madeId,
        words: 'Running the day shifts at a small port.',
      }),
    ]),
  );
});

test('a resume read from Profiles for a profile of its own goes into it, and leads back to it', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };
  const read = (await readStore(page, 'fillfree', 'profiles', profileId)) as {
    createdAt: number;
    contact: unknown;
  };
  // A profile made for "Another resume": nothing in it yet.
  await putRecord(page, 'fillfree', 'profiles', {
    ...read,
    id: 'profile-for-pilotage',
    createdAt: read.createdAt + 1,
    name: 'Pilotage roles',
    contact: {
      fullName: '',
      email: '',
      phone: '',
      location: { city: '', region: '', country: '', postalCode: '' },
    },
    experience: [],
  });

  await page.goto(
    `chrome-extension://${extensionId}/onboarding.html?from=profiles&profile=profile-for-pilotage#/resume`,
  );
  // The resume read for the other profile isn't this one's: the step asks for a file.
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();
  await giveResume(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(
    `chrome-extension://${extensionId}/dashboard.html?profile=profile-for-pilotage#/profiles`,
  );
  await expect(page.getByRole('button', { name: /\bProfile\b/u })).toContainText('Pilotage roles');
  await expect(page.getByText(/^Forms get .+\. Use this one instead$/u)).toBeVisible();
  expect(await storedSetting(page, 'profileInUse')).toBe(profileId);
  expect(await readStore(page, 'fillfree', 'profiles', 'profile-for-pilotage')).toMatchObject({
    name: 'Pilotage roles',
    contact: read.contact,
  });
  expect(await keptFiles(page)).toHaveLength(2);

  // That resume is the other profile's: a visit for the one forms get has none read yet.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html?from=profiles#/resume`);
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();
});

test('a resume read for a profile deleted meanwhile goes into one of its own, shown after', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };

  await page.goto(
    `chrome-extension://${extensionId}/onboarding.html?from=profiles&profile=since-deleted#/resume`,
  );
  await giveResume(page);
  const { profileId: madeId } = (await storedSetting(page, 'resumeImport')) as {
    profileId: string;
  };
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  await page.getByRole('button', { name: 'Continue' }).click();

  expect(madeId).not.toBe(profileId);
  await expect(page).toHaveURL(
    `chrome-extension://${extensionId}/dashboard.html?profile=${madeId}#/profiles`,
  );
  expect(await storedSetting(page, 'profileInUse')).toBe(profileId);
});

test('a new profile from another resume is read through setup and shown after', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  const { profileId } = (await storedSetting(page, 'resumeImport')) as { profileId: string };

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await page.getByRole('button', { name: 'New profile' }).click();
  const dialog = page.getByRole('dialog', { name: 'New profile' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Pilotage roles');
  await dialog.getByText('Another resume').click();
  await dialog.getByRole('button', { name: 'Make profile' }).click();

  await expect(page).toHaveURL(/\/onboarding\.html\?from=profiles&profile=[^&#]+#\/resume$/u);
  const madeId = new URL(page.url()).searchParams.get('profile') ?? '';
  await giveResume(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('button', { name: /\bProfile\b/u })).toContainText('Pilotage roles');
  expect(await storedSetting(page, 'profileInUse')).toBe(profileId);
  expect(await readStore(page, 'fillfree', 'profiles', madeId)).toMatchObject({
    name: 'Pilotage roles',
    contact: { fullName: 'Alex Rivera' },
  });
});
