import { expect, test } from './fixtures';
import { putSetting } from './onboarding-steps';
import { applicationRecord as record, daysIn } from './panel-page';
import { putRecord } from './storage';

/*
 * The person's search under the side panel's head card, on the built extension: nothing on a first
 * run; then what's in play and the week, the next interview and the soonest step, read from what
 * fillfree keeps, counted again as the goal changes in the dashboard, each row opening its
 * application there; and, once the panel has been used, the opening card itself.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

test('the panel’s quiet page shows the search, kept read, each row opening its own', async ({
  page,
  context,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const search = panel.getByRole('region', { name: 'Your search' });
  await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toBeVisible();
  // A first run has no search to show.
  await expect(search).toHaveCount(0);

  const { today } = await daysIn(page);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r1', {
      title: 'Deck Officer',
      company: 'Island Lines',
      stage: 'applied',
      sentAt: Date.now(),
      sentBy: 'person',
      steps: [{ id: 's1', words: 'Call the harbour master', at: 1, due: today }],
    }),
  );
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r2', { title: 'Harbour Pilot', company: 'Brightwater Ports', stage: 'interviewing' }),
  );
  await putRecord(page, 'fillfree', 'interviews', {
    uid: 'interview-1',
    calendarId: 'calendar-1',
    recordId: 'r2',
    title: 'Interview: Harbour Pilot',
    start: Date.now() + DAY,
    end: Date.now() + DAY + HOUR,
    place: '',
    people: [],
    foundAt: 1,
  });
  await panel.reload();

  await expect(search.getByText(/^2 in play\s·\s1 sent this week$/u)).toBeVisible();
  await expect(
    search.getByRole('link', { name: /^Interview Harbour Pilot at Brightwater Ports Tomorrow/u }),
  ).toBeVisible();
  const step = search.getByRole('link', { name: /^Next step Call the harbour master Due /u });
  await expect(step).toBeVisible();

  // A goal set in the dashboard counts in the panel at once.
  await page.reload();
  const head = page.locator('main header').first();
  await head.getByRole('button', { name: 'Set a weekly goal' }).click();
  await page.keyboard.type('3');
  await page.keyboard.press('Enter');
  await expect(head.getByText('1 of 3 sent this week')).toBeVisible();
  await expect(search.getByText(/^2 in play\s·\s1 of 3 sent this week$/u)).toBeVisible();

  const opened = context.waitForEvent('page');
  await step.click();
  await expect(await opened).toHaveURL(
    `chrome-extension://${extensionId}/dashboard.html#/applications/r1`,
  );

  // Once they've used the panel, it's the opening card, with the way to a job.
  await putSetting(page, 'formUsed', true);
  await panel.reload();
  await expect(search.getByText('1 of 3 sent this week', { exact: true })).toBeVisible();
  await expect(search).toContainText('2 in play.');
  await expect(panel.getByRole('heading', { name: 'open a job to start.' })).toHaveCount(0);
  await expect(search.getByRole('link', { name: 'Pick your job boards' })).toBeVisible();
  await expect(step).toBeVisible();
});
