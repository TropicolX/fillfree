import { expect, test } from './fixtures';
import { CALENDARS, fillDashboard } from './dashboard-content';
import { beside, withResume } from './panel-page';
import { allowed, refusing } from './refused';
import { settingsAt } from '../src/app/router';

/*
 * What fails, said where it failed with the way on, on the built extension (DESIGN 6, "Trouble"):
 * a page that can't be read, a choice that isn't kept, a disk with no room, and the agent's
 * notification, whose press goes to the application it's about.
 */

test.use({ grantedSites: [`${CALENDARS}/*`] });

const REMIND = 'Remind me when a next step is due';

test('a page that can’t read what it shows says so, and has it again once it can', async ({
  context,
  page,
  extensionId,
}) => {
  test.slow();
  await fillDashboard(page, context, extensionId);
  const pages = [
    ['#/jobs', 'fillfree couldn’t read your jobs.', 'Fleet Planner'],
    ['#/applications', 'fillfree couldn’t read your applications.', 'Cabin Crew'],
    ['#/interviews', 'fillfree couldn’t read your interviews.', 'Deck Officer'],
    [settingsAt('jobs'), 'fillfree couldn’t read these settings.', REMIND],
  ] as const;
  for (const [address, says, shows] of pages) {
    const shown = await context.newPage();
    await refusing(shown, 'reads');
    await shown.goto(`chrome-extension://${extensionId}/dashboard.html${address}`);
    await expect(shown.getByRole('alert').filter({ hasText: says }).first()).toBeVisible();
    await expect(shown.getByRole('link', { name: 'Report it' }).first()).toBeVisible();

    await allowed(shown);
    await shown.getByRole('button', { name: 'Try again' }).first().click();
    await expect(shown.getByText(shows).first()).toBeVisible();
    await expect(shown.getByRole('alert')).toHaveCount(0);
    await shown.close();
  }
});

test('a choice that isn’t kept goes back to what’s kept, says so under it, and is kept once it can be', async ({
  page,
  extensionId,
}) => {
  await refusing(page, 'writes');
  await page.goto(`chrome-extension://${extensionId}/dashboard.html${settingsAt('jobs')}`);
  const reminders = page.getByRole('region', { name: 'Reminders' });
  const remind = reminders.getByRole('switch', { name: REMIND });
  await expect(remind).toBeChecked();
  await remind.click({ force: true });
  await expect(reminders.getByRole('alert')).toContainText('That didn’t save.');
  await expect(remind).toBeChecked();

  await allowed(page);
  await remind.click({ force: true });
  await expect(remind).not.toBeChecked();
  await expect(reminders.getByRole('alert')).toHaveCount(0);
  // The switch turns as it's pressed: a reload before it's kept would lose it.
  await expect(reminders.getByText('Saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(remind).not.toBeChecked();
});

test('with the disk full, says there’s no room, and what makes some', async ({
  context,
  page,
  extensionId,
}) => {
  // The browser takes up to half a minute to see how little room is left.
  test.setTimeout(90_000);
  const origin = `chrome-extension://${extensionId}`;
  const browser = await context.newCDPSession(page);
  await browser.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 1_000 });
  await page.goto(`${origin}/dashboard.html${settingsAt('jobs')}`);
  const remind = page.getByRole('switch', { name: REMIND });
  const makeRoom = page.getByRole('button', { name: 'Make room' });
  await expect(async () => {
    await remind.click({ force: true });
    await expect(makeRoom).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByText('This computer has no room left for it.')).toBeVisible();

  await makeRoom.click();
  // None of the board's jobs are kept here to clear, so it's the person's own files.
  const asked = page.getByRole('dialog', { name: 'Make room on this computer' });
  await expect(asked).toContainText('Delete some files you don’t need');
  await asked.getByRole('button', { name: 'OK' }).click();
  await expect(asked).toHaveCount(0);
});

test('a press on the agent’s notification brings its application forward, or opens Applications', async ({
  context,
  page,
  extensionId,
  serviceWorker,
}) => {
  await withResume(page, extensionId);
  const { job } = await beside(context, extensionId);
  const tab = await serviceWorker.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    return tabs.find(({ url }) => url?.includes('job-boards.greenhouse.io'))?.id;
  });
  expect(tab).toBeDefined();
  const press = () =>
    serviceWorker.evaluate(
      (id) => {
        // As the browser tells it of a press.
        (chrome.notifications.onClicked as unknown as { dispatch: (id: string) => void }).dispatch(
          id,
        );
      },
      `fillfree-agent-${String(tab)}-1`,
    );
  const active = () =>
    serviceWorker.evaluate(async () => {
      const tabs = await chrome.tabs.query({ active: true });
      return tabs.map(({ id }) => id);
    });
  await page.bringToFront();
  await expect.poll(active).not.toContain(tab);

  await press();
  await expect.poll(active).toContain(tab);

  // Its tab has gone: what it did is on the Applications page.
  await job.close();
  const opening = context.waitForEvent('page');
  await press();
  const opened = await opening;
  await expect(opened).toHaveURL(/dashboard\.html#\/applications$/);
});
