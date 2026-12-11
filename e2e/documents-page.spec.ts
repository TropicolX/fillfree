import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';
import { giveResume, putSetting, storedSetting } from './onboarding-steps';

/*
 * The Documents page in the built extension: the profile in use set as a resume in the extension's
 * own copy of Inter, its PDF saved as a download, and a way to a resume where none was read,
 * through setup's resume and "check your profile" and back.
 */

/** "Plain · A4 · 1 page", whatever the paper and the length. */
const SUMMARY = /^Plain · (A4|Letter) · \d+ pages?$/u;

test('shows the profile in use as a resume, and saves its PDF under their name', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents`);

  const first = page.getByRole('group', { name: /^Page 1 of \d+$/u });
  await expect(first).toContainText('Alex Rivera');
  await expect(page.getByText(SUMMARY)).toBeVisible();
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
});

test('with no resume read, takes one through setup’s resume and check, then back', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/documents`);
  // Setup was left at its practice run, where it's to stay.
  await putSetting(page, 'onboardingStep', 'practice');
  await expect(page.getByRole('heading', { name: 'no resume yet.' })).toBeVisible();
  await page.getByRole('button', { name: 'add your resume' }).click();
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
  await expect(page.getByText(SUMMARY)).toBeVisible();
  expect(await storedSetting(page, 'onboardingStep')).toBe('practice');
});
