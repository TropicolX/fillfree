import { expect, test } from './fixtures';
import { putSetting } from './onboarding-steps';

/*
 * The Jobs page with no job yet and the job board off, in the built extension: what the feed reads,
 * counted from its employers, and "Change them", which opens Settings at its "Job feed".
 */

test('says what the feed reads, and “Change them” opens Settings at the feed', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putSetting(page, 'boardPlaces', []);
  await putSetting(page, 'feedEmployers', [
    { board: 'lever', name: 'northwind', company: 'Northwind Freight' },
    { board: 'ashby', name: 'kelpline', company: 'Kelpline' },
  ]);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await expect(page.getByText('no jobs yet.')).toBeVisible();
  await expect(
    page.getByText('From 2 employers’ job boards, Hacker News and Remote OK.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText('Your first jobs land here after the next read.')).toBeVisible();

  await page.getByRole('link', { name: 'Change them' }).click();
  const title = page.getByRole('heading', { name: 'Job feed' });
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport();
});
