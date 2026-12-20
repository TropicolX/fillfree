import { expect, test } from './fixtures';
import { feedJob as job, applicationRecord as record } from './panel-page';
import { putRecord } from './storage';

/*
 * New jobs in the side panel away from a job, on the built extension (DESIGN 7, "New jobs in the
 * panel, away from a job"): a line on a first run; then the jobs kept since the Jobs page was
 * last looked at, less any in the applications, each opening its job in the dashboard; gone once
 * the Jobs page has been looked at.
 */

test('the panel away from a job lists the new jobs, each opening its own, until the Jobs page is looked at', async ({
  page,
  context,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const fresh = panel.getByRole('region', { name: 'New jobs' });
  await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
  // A first run: no job kept yet, and the way to the boards.
  await expect(fresh).toContainText('No jobs yet. Pick the boards they come from');

  const now = Date.now();
  const titles = ['Port Clerk', 'Deck Officer', 'Route Analyst', 'Fleet Planner', 'Dock Scheduler'];
  for (const [at, title] of titles.entries()) {
    await putRecord(page, 'fillfree', 'jobs', job(`job-${String(at + 1)}`, title, now + at));
  }
  // One of them is already in the applications.
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r1', { title: 'Fleet Planner', company: 'Island Lines', jobId: 'job-4' }),
  );
  await panel.reload();

  await expect(fresh.getByRole('link')).toHaveText([
    /^Dock Scheduler\s*Island Lines\s·\sYstad, Sweden$/u,
    /^Route Analyst\s*Island Lines/u,
    /^Deck Officer\s*Island Lines/u,
    '1 more on the Jobs page',
  ]);
  const opened = context.waitForEvent('page');
  await fresh.getByRole('link', { name: /^Dock Scheduler/u }).click();
  await expect(await opened).toHaveURL(
    `chrome-extension://${extensionId}/dashboard.html#/jobs/job-5`,
  );

  // A look at the Jobs page: none of them is new any more.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(fresh).toHaveCount(0);
});
