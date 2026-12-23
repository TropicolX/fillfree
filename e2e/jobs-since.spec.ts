import { CALENDARS, fillDashboard, openPage } from './dashboard-content';
import { expect, test } from './fixtures';

/*
 * What came since the last visit, on Jobs (DESIGN 7, "What changed since the last visit, on Jobs"),
 * in the built extension: back today after a look yesterday, the head counts the job kept since
 * and the interviews the calendar found, a reload the same day keeps the line, and its interviews
 * open the Interviews page.
 */

test.use({ grantedSites: [`${CALENDARS}/*`] });

test('Jobs says what came since yesterday’s visit, and a reload the same day keeps it', async ({
  page,
  context,
  extensionId,
}) => {
  await fillDashboard(page, context, extensionId);
  const since = () => page.getByRole('paragraph').filter({ hasText: /^Since yesterday:/u });

  await openPage(page, extensionId, 'jobs', true);
  await expect(since()).toHaveText('Since yesterday: 1 new job, 2 interviews found.');

  await openPage(page, extensionId, 'jobs', true);
  await expect(since()).toHaveText('Since yesterday: 1 new job, 2 interviews found.');

  await since().getByRole('link', { name: '2 interviews found' }).click();
  await expect(page).toHaveURL(/#\/interviews$/u);
});
