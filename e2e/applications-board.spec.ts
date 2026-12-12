import { expect, test } from './fixtures';
import { putRecord } from './storage';

/*
 * The tracker's board on the built dashboard's Applications page: the applications kept, each in
 * its stage's column, by its job where the feed has it.
 */

const DAY = 24 * 60 * 60 * 1000;

const JOB = {
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'lever',
  sourceId: 'northwind/1',
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  place: 'Ystad, Sweden',
  listing: 'https://jobs.lever.co/northwind/1',
  application: { state: 'unknown' },
  alsoOn: [],
};

const record = (id: string, over: Record<string, unknown>) => ({
  id,
  createdAt: Date.now() - 9 * DAY,
  updatedAt: Date.now() - 9 * DAY,
  address: `https://jobs.lever.co/northwind/${id}/apply`,
  title: '',
  stage: 'saved',
  moves: [],
  by: 'panel',
  documents: [],
  answers: [],
  ...over,
});

test('the board shows each application in its stage, by its job where the feed has it', async ({
  page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'jobs', JOB);
  await putRecord(
    page,
    'fillfree',
    'records',
    record('r1', {
      title: 'Job Application for Fleet Planner at Northwind Freight',
      jobId: JOB.id,
      stage: 'screening',
      sentAt: Date.now() - 4 * DAY,
      sentBy: 'agent',
      moves: [{ to: 'screening', at: Date.now() - DAY }],
    }),
  );
  await putRecord(page, 'fillfree', 'records', record('r2', { title: 'Harbour Pilot' }));
  await page.reload();

  const board = page.getByRole('region', { name: /^Your applications/ });
  await expect(board.getByRole('heading', { level: 2 })).toHaveText('Your applications 2');
  // By the job the feed has, not the page's own title.
  await expect(board.getByRole('list', { name: 'Screening 1' })).toContainText('Fleet Planner');
  await expect(board.getByRole('list', { name: 'Screening 1' })).toContainText('Northwind Freight');
  // Else by the page's own title.
  await expect(board.getByRole('list', { name: 'Saved 1' })).toContainText('Harbour Pilot');
  await expect(board.getByRole('heading', { name: 'Withdrawn 0' })).toBeVisible();

  // The seven are wider than the page at 1024px: the board scrolls sideways, the page doesn't.
  const sideways = await board.evaluate((section) => {
    const row = section.querySelector('h3')?.parentElement?.parentElement;
    return row !== null && row !== undefined && row.scrollWidth > row.clientWidth;
  });
  expect(sideways).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
});

test('a card moved from its menu stays moved, and Undo puts it back', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'records', record('r2', { title: 'Harbour Pilot' }));
  await page.reload();
  const board = page.getByRole('region', { name: /^Your applications/ });

  await board.getByRole('button', { name: 'Move: Harbour Pilot' }).click();
  await page.getByRole('menuitem', { name: 'Interviewing' }).click();
  await expect(board.getByRole('list', { name: 'Interviewing 1' })).toContainText('Harbour Pilot');
  await expect(page.getByText('Moved to Interviewing.')).toBeVisible();

  // Kept: the page opened again has it there.
  await page.reload();
  await expect(board.getByRole('list', { name: 'Interviewing 1' })).toContainText('Harbour Pilot');
  await board.getByRole('button', { name: 'Move: Harbour Pilot' }).click();
  await page.getByRole('menuitem', { name: 'Offer' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(board.getByRole('list', { name: 'Interviewing 1' })).toContainText('Harbour Pilot');
  await expect(board.getByRole('heading', { name: 'Offer 0' })).toBeVisible();
});
