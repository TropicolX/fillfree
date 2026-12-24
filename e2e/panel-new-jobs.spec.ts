import { expect, test } from './fixtures';
import { feedJob as job, applicationRecord as record, withNewJobs, withResume } from './panel-page';
import { putRecord } from './storage';

/*
 * New jobs in the side panel away from a job, on the built extension (DESIGN 7, "New jobs in the
 * panel, away from a job"): on a first run, the way to the boards they come from on the opening
 * card; then the way to the Jobs page there, and the jobs kept since it was last looked at, less any
 * in the applications, each opening its job in the dashboard; gone once it has been looked at.
 * With a resume read, the best fits come first, each with its score.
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
  const card = panel.getByRole('region', { name: 'open a job to start.' });
  const boards = context.waitForEvent('page');
  await card.getByRole('link', { name: 'Pick your job boards' }).click();
  await expect(await boards).toHaveURL(
    `chrome-extension://${extensionId}/dashboard.html#/settings/jobs?focus=feed`,
  );
  await expect(fresh).toHaveCount(0);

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

  await expect(card.getByRole('link')).toHaveText('Find a job');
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

test('with a resume read, the panel’s new jobs are the best fits first, each with its score', async ({
  page,
  context,
  extensionId,
}) => {
  await withResume(page, extensionId);
  await withNewJobs(page);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const fresh = panel.getByRole('region', { name: 'New jobs, best fit first' });
  await expect(fresh.getByRole('link')).toHaveCount(4);
  const rows = fresh.getByRole('listitem').getByRole('link');
  await expect(rows.nth(0)).toHaveAccessibleName(
    /^Service Designer Brightwater Ports\s·\sYstad, Sweden Fit \d+ of 100$/u,
  );
  await expect(rows.nth(1)).toHaveAccessibleName(/^Route Analyst .* Fit \d+ of 100$/u);
  await expect(rows.nth(2)).toHaveAccessibleName(/^Deck Officer .* Fit \d+ of 100$/u);
  await expect(fresh.getByRole('link').last()).toHaveText('1 more on the Jobs page');
});
