import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume, putSetting, settled, storedSetting } from './onboarding-steps';

/*
 * Onboarding's step 3, "check your profile" (SPEC 4.1): what fillfree read, grouped with counts,
 * only its doubts marked, the rest folded away; "looks right" vouches for it all, and "fix these
 * later" leaves the doubts, and the step, for later.
 */

const DOUBTS = [
  { field: 'contact.fullName', reason: 'It was all in capitals' },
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
    { field: 'contact.fullName', reason: 'It was all in capitals' },
    {
      field: 'experience.experience-1.title',
      reason: 'Check which is the role and which the company',
    },
    { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
  ]);
  // The step's parts rise in as it opens: measured before they stop, two boxes read one after the
  // other are a few pixels apart (a full run under load).
  await settled(page);
  const role = read(page).locator('[data-entry]').filter({ hasText: 'Product Designer' }).first();
  const line = await role.getByText('Product Designer, Tessel', { exact: true }).boundingBox();
  if (line === null) throw new Error('The role isn’t drawn.');
  const reasons = role.locator('[data-fix]');
  await expect(reasons).toHaveCount(2);
  // Two on one line, so each starts with the words it's about.
  for (const [words, fix] of [
    [
      'Product Designer, Tessel: Check which is the role and which the company',
      'experience.experience-1.title',
    ],
    ['2017 to 2021: The dates were unclear', 'experience.experience-1.dates'],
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

test('shows what the resume gave, grouped with counts, with only the doubts marked', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('check these 3.');
  await expect(read(page)).toContainText(
    'Alex Rivera·alex.rivera@example.com·+1 555 0100 200·Portland, ORIt was all in capitals',
  );
  // The role in doubt shows, and the other is folded away until asked for.
  await expect(read(page)).toContainText('Experience · 2');
  await expect(read(page)).toContainText(
    'Product Designer, Tessel·2017 to 2021·1 bulletThe dates were unclear',
  );
  await expect(read(page)).not.toContainText('Senior Product Designer, Parcel');
  const more = read(page).getByRole('button', { name: '1 more' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(read(page)).toContainText('Senior Product Designer, Parcel·2021 to now');
  await read(page).getByRole('button', { name: 'Show fewer' }).click();
  await expect(read(page)).not.toContainText('Senior Product Designer, Parcel');
  await expect(read(page)).toContainText('Education · 1');
  await expect(read(page)).toContainText('Skills · 4');
  await expect(read(page)).toContainText('Your AI filled this in');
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

test('with nothing to check it says so, and Enter goes on', async ({ page, extensionId }) => {
  await checkProfile(page, extensionId, []);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('nothing to check.');
  await expect(page.getByRole('button', { name: 'Fix these later' })).toHaveCount(0);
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

test('when the profile the resume filled is gone, the step still has a way on', async ({
  page,
  extensionId,
}) => {
  await checkProfile(page, extensionId);
  const summary = (await storedSetting(page, 'resumeImport')) as Record<string, unknown>;
  await putSetting(page, 'resumeImport', { ...summary, profileId: 'a-profile-since-deleted' });
  await page.reload();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('your profile.');
  await page.getByRole('button', { name: 'continue' }).click();
  await expect(page).toHaveURL(/#\/answers$/);
});
