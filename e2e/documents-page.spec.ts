import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';
import { giveResume, putSetting, storedSetting } from './onboarding-steps';
import { putRecord, readStore } from './storage';

/*
 * The Documents page in the built extension: the profile in use set as a resume in the extension's
 * own copy of Inter, its PDF and Word file saved as downloads, and a way to a resume where none
 * was read, through setup's resume and "check your profile" and back, another profile's resume
 * chosen there without changing the one forms get, and a template chosen and kept.
 */

/** The head's line, "1 page to send.", whatever the length. */
const PAGES = /^\d+ pages? to send\.$/u;

/** The head's sentence for the resume set in `template`, whatever the paper. */
const setIn = (template: string) =>
  new RegExp(`^Your profile as a resume, in ${template} on (A4|Letter) paper\\.`, 'u');

test('shows the profile in use as a resume, and saves its PDF and Word file', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents`);

  const first = page.getByRole('group', { name: /^Page 1 of \d+$/u });
  await expect(first).toContainText('Alex Rivera');
  await expect(page.getByText(PAGES)).toBeVisible();
  await expect(page.getByText(setIn('Plain'))).toBeVisible();
  // Drawn in the faces the PDF is set in, read from the extension's own files, not a fallback.
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready;
      const loaded = [...document.fonts].filter(
        ({ family, status }) =>
          family.replaceAll('"', '') === 'fillfree document' && status === 'loaded',
      );
      return [...new Set(loaded.map(({ weight }) => weight))].sort();
    }),
  ).toEqual(['400', '700']);

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('Alex Rivera resume.pdf');
  await expect(
    page.getByText('PDF made: Alex Rivera resume.pdf. Look for it in your browser’s downloads.'),
  ).toBeVisible();
  const bytes = await readFile(await download.path());
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');

  const downloadingWord = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Word' }).click();
  const word = await downloadingWord;
  expect(word.suggestedFilename()).toBe('Alex Rivera resume.docx');
  await expect(
    page.getByText(
      'Word file made: Alex Rivera resume.docx. Look for it in your browser’s downloads.',
    ),
  ).toBeVisible();
  // A zip, as every Word file is, with what each of its parts is first.
  const wordBytes = await readFile(await word.path());
  expect(wordBytes.subarray(0, 2).toString('latin1')).toBe('PK');
  expect(wordBytes.subarray(30, 49).toString('latin1')).toBe('[Content_Types].xml');
});

test('with no resume read, takes one through setup’s resume and check, then back', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents`);
  // Setup was left at its practice run, where it's to stay.
  await putSetting(page, 'onboardingStep', 'practice');
  await expect(page.getByText('no resume yet.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add your resume' }).click();
  await expect(page).toHaveURL(
    `chrome-extension://${extensionId}/onboarding.html?from=documents#/resume`,
  );
  await expect(page.getByRole('button', { name: 'Back to documents' })).toBeVisible();

  await giveResume(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('region', { name: 'What fillfree read' })).toBeVisible();
  await page.getByRole('button', { name: 'Looks right' }).click();

  await expect(page).toHaveURL(`chrome-extension://${extensionId}/dashboard.html#/documents`);
  await expect(page.getByRole('group', { name: /^Page 1 of \d+$/u })).toContainText('Alex Rivera');
  await expect(page.getByText(PAGES)).toBeVisible();
  await expect(page.getByText(setIn('Plain'))).toBeVisible();
  expect(await storedSetting(page, 'onboardingStep')).toBe('practice');
});

test('shows another profile’s resume when chosen, and opens that one on Profiles', async ({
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
  await putRecord(page, 'fillfree', 'profiles', {
    ...read,
    id: 'profile-for-pilotage',
    createdAt: read.createdAt + 1,
    name: 'Pilotage roles',
    headline: 'Harbour pilot \u2605 deck officer',
  });

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents`);
  await expect(page.getByText('Forms get this one.')).toBeVisible();
  await page.getByRole('button', { name: /\bProfile\b/u }).click();
  await page.getByRole('option', { name: 'Pilotage roles' }).click();
  await expect(page.getByRole('group', { name: /^Page 1 of \d+$/u })).toContainText(
    'Harbour pilot \u2605 deck officer',
  );
  await expect(page.getByText(`Forms get ${read.name}.`)).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'A character prints as a black bar' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Open your profile' }).click();
  await expect(page).toHaveURL(
    `chrome-extension://${extensionId}/dashboard.html?profile=profile-for-pilotage#/profiles`,
  );
  await expect(page.getByRole('button', { name: /\bProfile\b/u })).toContainText('Pilotage roles');
  expect(await storedSetting(page, 'profileInUse')).toBe(profileId);
});

test('sets the resume in the template chosen, and keeps it for next time', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents`);
  const template = (name: string) => page.getByRole('radio', { name });
  await expect(template('Plain')).toBeChecked();

  await page.getByRole('radiogroup', { name: 'Template' }).getByText('Banner').click();
  await expect(page.getByText(setIn('Banner'))).toBeVisible();
  await expect.poll(() => storedSetting(page, 'resumeTemplate')).toBe('banner');

  await page.reload();
  await expect(template('Banner')).toBeChecked();
  await expect(page.getByText(setIn('Banner'))).toBeVisible();
});
