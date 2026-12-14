import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { beside, card, URGENT, withResume } from './panel-page';
import { runStatus } from './sites';
import { putRecord, readStore } from './storage';

/*
 * A how-you-work answer kept for the profile forms get, then for every profile and back again
 * from the side panel (SPEC 4.14's scopes), the real bank's entry read after each press.
 */

const FERRY_CREW = { id: 'profile-ferry-crew', createdAt: 1, updatedAt: 1, name: 'Ferry crew' };

/** The how-I-work entries in the bank, each by the profile it's offered under. */
async function howIWork(page: Page): Promise<(string | null)[]> {
  const keys = (await readStore(page, 'fillfree', 'bank')) as string[];
  const entries = await Promise.all(keys.map((key) => readStore(page, 'fillfree', 'bank', key)));
  return (entries as { shelf: string; profileId: string | null }[])
    .filter(({ shelf }) => shelf === 'how-i-work')
    .map(({ profileId }) => profileId);
}

test('keeps a how-you-work answer for every profile at a press, and for its own again', async ({
  context,
  page,
  extensionId,
}) => {
  await withResume(page, extensionId);
  await putRecord(page, 'fillfree', 'profiles', FERRY_CREW);
  const { panel, job } = await beside(context, extensionId, {
    path: '/practice-studio/jobs/4100/how',
  });

  await panel.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(panel)).toHaveText(/^Filled/);
  await expect(card(panel).getByRole('heading')).toHaveText(URGENT);
  await card(panel).getByRole('radio', { name: 'A habit' }).click();
  await card(panel).getByLabel('In a line, how you do it').fill('I sort by deadline');
  await card(panel).getByRole('button', { name: 'Write it' }).click();
  await card(panel).getByRole('button', { name: 'Use this' }).click();
  await expect(job.locator('#question_1')).toHaveValue('I sort by deadline. It’s a habit for me.');

  // Kept for the profile forms get, the one read from the resume.
  const line = panel.getByText(/^Your answer on how you work is kept for .+\.$/);
  await expect(line).toBeVisible();
  const [own] = await howIWork(page);
  expect(own).toEqual(expect.any(String));
  expect(own).not.toBe(FERRY_CREW.id);

  await panel.getByRole('button', { name: 'Keep it for every profile' }).click();
  await expect(panel.getByText('Kept for every profile.')).toBeVisible();
  await expect.poll(() => howIWork(page)).toEqual([null]);

  await panel.getByRole('button', { name: /^Keep it for .+ only$/ }).click();
  await expect(line).toBeVisible();
  await expect.poll(() => howIWork(page)).toEqual([own]);
});
