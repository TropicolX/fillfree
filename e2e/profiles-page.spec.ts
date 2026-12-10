import { expect, test } from './fixtures';
import { giveResume, putSetting, storedSetting } from './onboarding-steps';
import { readStore } from './storage';

/*
 * The Profiles page over what fillfree keeps (SPEC 4.2): the profile the resume was read into,
 * changed in place and kept for the next visit, and a way to a resume where none was read.
 */

test('shows the profile the resume was read into, and keeps a fix there', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page);
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  const doubt = { field: 'contact.fullName', reason: 'It was all in capitals' };
  await putSetting(page, 'resumeImport', { ...summary, unsure: [doubt] });

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await expect(page.getByText('1 of these needs a look. It’s on the highlighter.')).toBeVisible();
  await page.getByRole('button', { name: 'Fix', exact: true }).click();
  await page.getByLabel('Name').fill('Alex Q. Rivera');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('on the highlighter', { exact: false })).toHaveCount(0);

  expect(await storedSetting(page, 'resumeImport')).toMatchObject({ unsure: [] });
  expect(
    await readStore(page, 'fillfree', 'profiles', summary['profileId'] as string),
  ).toMatchObject({ contact: { fullName: 'Alex Q. Rivera' } });
  await page.reload();
  await expect(page.getByText('Alex Q. Rivera')).toBeVisible();
});

test('with no resume read, offers one, which opens setup’s resume step', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/profiles`);
  await expect(page.getByRole('heading', { name: 'no profile yet.' })).toBeVisible();
  await page.getByRole('button', { name: 'add your resume' }).click();
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/onboarding.html#/resume`);
});
