import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  changeAnything,
  dropFile,
  dropResume,
  giveResume,
  holdReads,
  ownPaper,
  putSetting,
  releaseReads,
  settled,
  storedSetting,
} from './onboarding-steps';
import { clearStore } from './storage';

/*
 * Onboarding's step 3, "check your profile" (SPEC 4.1): only what fillfree doubts, marked here and
 * on their paper; all of it, grouped with counts, a press away; "looks right" vouches for it all,
 * and "fix these later" leaves the doubts, and the step, for later.
 */

const DOUBTS = [
  { field: 'contact.fullName', reason: 'Changed from all capitals' },
  { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
  { field: 'skills', reason: 'Your AI filled this in' },
];

/** Alex Rivera's resume read, with `doubts` as fillfree's, then the profile step. */
async function checkProfile(page: Page, extensionId: string, doubts = DOUBTS) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await giveResume(page);
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  await putSetting(page, 'resumeImport', { ...summary, unsure: doubts });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

const read = (page: Page) => page.getByRole('region', { name: 'What fillfree read' });

test('a line’s doubts sit under it, a reason a line, each with its “Fix” beside it', async ({
  page,
  extensionId,
}) => {
  // Two on one role, as the design reference draws it: its title and its dates.
  await checkProfile(page, extensionId, [
    { field: 'contact.fullName', reason: 'Changed from all capitals' },
    {
      field: 'experience.experience-1.title',
      reason: 'Check which is the role and which the company',
    },
    { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
  ]);
  // The step's parts rise in as it opens: measured before they stop, two boxes read one after the
  // other are a few pixels apart (a full run under load).
  await settled(page);
  const role = read(page).locator('[data-entry]').filter({ hasText: 'Product Designer, Tessel' });
  const line = await role.getByText('Product Designer, Tessel', { exact: true }).boundingBox();
  if (line === null) throw new Error('The role isn’t drawn.');
  const reasons = role.locator('[data-fix]');
  await expect(reasons).toHaveCount(2);
  // Two on one line, each naming what it's about, never the highlighted words over it again.
  for (const [words, fix] of [
    ['Check which is the role and which the company', 'experience.experience-1.title'],
    ['The dates were unclear', 'experience.experience-1.dates'],
  ] as const) {
    const reason = role.getByText(words, { exact: true });
    const said = await reason.boundingBox();
    const button = await role.locator(`[data-fix="${fix}"]`).boundingBox();
    if (said === null || button === null) throw new Error(`“${words}” isn’t drawn.`);
    // Under the line it's about, not run on after it.
    expect(said.y).toBeGreaterThanOrEqual(line.y + line.height);
    // Its "Fix" just after it, on the same line.
    expect(Math.abs(button.y + button.height / 2 - (said.y + said.height / 2))).toBeLessThan(3);
    expect(button.x).toBeGreaterThan(said.x + said.width);
    expect(button.x - (said.x + said.width)).toBeLessThan(16);
    // At 14px, the size that doesn't chop the line above.
    expect(await reason.evaluate((element) => getComputedStyle(element).fontSize)).toBe('14px');
  }
});

test('shows only what it doubts, the same lines as marked on their paper, and the rest a press away', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 3.');
  await expect(read(page)).toContainText(
    'Alex Rivera·alex.rivera@example.com·+1 555 0100 200·Portland, ORChanged from all capitals',
  );
  await expect(read(page).locator('[data-entry]').filter({ hasText: 'Designer' })).toHaveText([
    'Product Designer, Tessel·2017 to 2021·1 bulletThe dates were unclearFix',
  ]);
  await expect(read(page)).toContainText('Your AI filled this in');
  await expect(read(page)).not.toContainText('Education');
  // The whole of it is on the paper beside it, whose marks are for the eye.
  await expect(ownPaper(page)).toContainText('Parcel');
  await expect(ownPaper(page)).toContainText('Tessel');

  await changeAnything(page);
  // The current role leads, as on the resume, and the older one in doubt follows it: with both
  // in view, nothing's folded.
  await expect(read(page)).toContainText('Experience · 2');
  await expect(read(page).locator('[data-entry]').filter({ hasText: 'Designer' })).toContainText([
    'Senior Product Designer, Parcel·2021 to now·2 bullets',
    'Product Designer, Tessel·2017 to 2021·1 bulletThe dates were unclear',
  ]);
  await expect(read(page).getByRole('button', { name: /^\d+ more$/u })).toHaveCount(0);
  await expect(read(page)).toContainText('Education · 1');
  await expect(read(page)).toContainText('Skills · 4');
  await page.getByRole('button', { name: 'Show less' }).click();
  await expect(read(page)).not.toContainText('Education');
});

test('"looks right" vouches for all of it: the doubts go, the step is done, and step 4 is next', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);

  await page.getByRole('button', { name: 'Looks right' }).click();

  await expect(page).toHaveURL(/#\/answers$/);
  expect(await storedSetting(page, 'resumeImport')).toMatchObject({ unsure: [] });
  expect(await storedSetting(page, 'onboardingDone')).toContain('profile');
});

test('what’s to check stays so where a resume given since couldn’t be read', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);
  const heading = page.getByRole('heading', { level: 1 });
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await expect(heading).toHaveText('2 roles, 1 degree, 4 skills.');
  await dropFile(page, {
    name: 'resume.pdf',
    type: 'application/pdf',
    bytes: Buffer.from('%PDF-1.7 and nothing else'),
  });
  await expect(heading).toHaveText('that one won’t open.');
  await expect(ownPaper(page).locator('mark')).toHaveCount(3);

  // On their AI's step, and on their details, whose one way on is still to vouch for them.
  await page.evaluate(() => {
    location.hash = '#/ai';
  });
  await expect(heading).toHaveText('pick your AI.');
  await expect(ownPaper(page).locator('mark')).toHaveCount(3);
  await page.evaluate(() => {
    location.hash = '#/profile';
  });
  await expect(heading).toHaveText('check these 3.');
  await page.getByRole('button', { name: 'Looks right' }).click();
  await expect(page).toHaveURL(/#\/answers$/);
  expect(await storedSetting(page, 'resumeImport')).toMatchObject({ unsure: [] });
});

test('a resume still being read is theirs, where the file given over it can’t be read', async ({
  page,
  extensionId,
}) => {
  await holdReads(page);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeFocused();
  for (const over of [
    { bytes: Buffer.from('%PDF-1.7 and nothing else'), said: 'that one won’t open.' },
    { bytes: Buffer.alloc(21_000_000), said: 'that one’s too big.' },
  ]) {
    await test.step(over.said, async () => {
      await dropResume(page);
      await expect(page.getByText('Reading alex-rivera.pdf on this device')).toBeVisible();
      await dropFile(page, { name: 'over.pdf', type: 'application/pdf', bytes: over.bytes });
      await releaseReads(page);
      await expect(heading).toHaveText(over.said);
      await expect(ownPaper(page)).toContainText('Alex Rivera');
      await expect.poll(() => storedSetting(page, 'onboardingDone')).toContain('resume');

      await page.evaluate(() => {
        location.hash = '#/profile';
      });
      await expect(heading).toHaveText('nothing to check.');
      await expect(page.getByText('This is what fillfree read from your resume.')).toBeVisible();

      // As on a first visit, for the next.
      await clearStore(page, 'fillfree', 'profiles');
      await clearStore(page, 'fillfree', 'settings');
      await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
      await page.reload();
      await expect(heading).toHaveText('drop your resume.');
    });
  }
});

test('going on from one profile’s details leaves another’s still to check', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  await putSetting(page, 'resumeImport', { ...summary, profileId: 'another' });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/#\/answers$/);
  expect(await storedSetting(page, 'resumeImport')).toMatchObject({
    profileId: 'another',
    unsure: DOUBTS,
  });
});

test('"fix these later" goes on, and leaves the doubts and the step for later', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);

  await page.getByRole('button', { name: 'Fix these later' }).click();

  await expect(page).toHaveURL(/#\/answers$/);
  expect(await storedSetting(page, 'resumeImport')).toMatchObject({ unsure: DOUBTS });
  expect(await storedSetting(page, 'onboardingDone')).not.toContain('profile');
});

test('with nothing to check it says so, nothing to vouch for, and Enter goes on', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId, []);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  await expect(page.getByRole('button', { name: 'Fix these later' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Looks right' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/answers$/);
  expect(await storedSetting(page, 'onboardingDone')).toContain('profile');
});

test('says a reason once, though two parts of a role share it', async ({ page, extensionId }) => {
  await checkProfile(page, extensionId, [
    { field: 'experience.experience-1.title', reason: 'Your AI filled this in' },
    { field: 'experience.experience-1.dates', reason: 'Your AI filled this in' },
  ]);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 2.');
  // The reason carries its "fix" with it.
  await expect(read(page).getByText('Your AI filled this in')).toHaveCount(1);
});

test('when the profile the resume filled is gone it says so, with a way to add it and a way on', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/ai`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  // Deleted in another tab, with setup still open in this one.
  await clearStore(page, 'fillfree', 'profiles');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/profile`);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'that profile isn’t here any more.',
  );
  await expect(page.getByRole('button', { name: 'Add a resume' })).toBeVisible();
  await page.getByRole('button', { name: 'Go on without one' }).click();
  await expect(page).toHaveURL(/#\/answers$/);
});
