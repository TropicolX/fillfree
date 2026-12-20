import { expect, test } from './fixtures';
import { putRecord } from './storage';

/*
 * A job opened from the Jobs list on the built dashboard: in the list's place, at an address of
 * its own that keeps the search, so a reload opens it again and back finds the list searched, with
 * its posting as the device keeps it.
 */

const DAY = 24 * 60 * 60 * 1000;

/** A made-up job as the feed keeps one from an employer's board. */
const job = (at: number, title: string, more: Record<string, unknown> = {}) => ({
  id: `job-${String(at)}`,
  createdAt: at,
  updatedAt: at,
  source: 'lever',
  sourceId: `practice-studio/${String(at)}`,
  title,
  company: 'Practice Studio',
  place: 'Ystad, Sweden',
  listing: `https://jobs.lever.co/practice-studio/${String(at)}`,
  application: { state: 'unknown' },
  alsoOn: [],
  ...more,
});

test('a job opens from its title in the list’s place with its posting, keeps its address over a reload, and back finds the search', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', job(3, 'Deck Officer'));
  await putRecord(
    page,
    'fillfree',
    'jobs',
    job(2, 'Harbour Pilot', {
      workplace: 'hybrid',
      postedAt: Date.now() - 2 * DAY,
      pay: { currency: 'SEK', min: 42_000, max: 48_000, per: 'month' },
    }),
  );
  await putRecord(page, 'fillfree', 'jobs', job(1, 'Harbour Pilot Trainee'));
  await putRecord(page, 'fillfree', 'postings', {
    jobId: 'job-2',
    from: 'lever|practice-studio/2',
    stamp: '0'.repeat(64),
    reader: 2,
    parts: [
      { headings: [], lines: ['Bring ships in and out of a busy harbour, day and night.'] },
      {
        headings: ['What you bring'],
        lines: ['A pilot’s licence', 'Five years at sea'],
        items: [0, 1],
      },
    ],
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs?role=pilot`);
  // The list is read once a look.
  await page.reload();
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  await expect(rows).toHaveCount(2);

  await rows.getByRole('link', { name: 'Harbour Pilot', exact: true }).click();
  const detail = page.getByRole('article', { name: 'Harbour Pilot' });
  await expect(detail).toBeVisible();
  await expect(page).toHaveURL(/#\/jobs\/job-2\?role=pilot$/);
  await expect(detail.getByRole('heading', { name: 'Harbour Pilot' })).toBeFocused();
  await expect(detail).toContainText('Practice Studio · Ystad, Sweden · Hybrid');
  await expect(detail).toContainText('a month · Posted 2 days ago');
  await expect(detail.getByRole('heading', { name: 'What you bring' })).toBeVisible();
  await expect(detail.getByRole('listitem').filter({ hasText: 'A pilot’s licence' })).toBeVisible();
  await expect(detail.getByRole('link', { name: 'Lever', exact: true })).toHaveAttribute(
    'href',
    'https://jobs.lever.co/practice-studio/2',
  );

  await page.reload();
  await expect(detail).toBeVisible();

  await detail.getByRole('link', { name: 'Back to jobs' }).click();
  await expect(page).toHaveURL(/#\/jobs\?role=pilot$/);
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole('textbox', { name: 'Role or company' })).toHaveValue('pilot');
});

test('a job whose application has gone says where it stands in place of its ways, and opens the application', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await putRecord(page, 'fillfree', 'jobs', job(2, 'Harbour Pilot'));
  await putRecord(page, 'fillfree', 'jobs', job(1, 'Deck Officer'));
  // Sent from the job, and moved on since; the other only saved.
  for (const [id, jobId, stage] of [
    ['record-1', 'job-2', 'screening'],
    ['record-2', 'job-1', 'saved'],
  ] as const) {
    await putRecord(page, 'fillfree', 'records', {
      id,
      createdAt: Date.now() - 4 * DAY,
      updatedAt: Date.now() - DAY,
      address: `https://jobs.lever.co/practice-studio/${jobId}/apply`,
      title: 'Harbour Pilot',
      jobId,
      stage,
      ...(stage === 'saved' ? {} : { sentAt: Date.now() - 4 * DAY }),
      moves: stage === 'saved' ? [] : [{ to: stage, at: Date.now() - DAY }],
      by: 'panel',
      documents: [],
      answers: [],
      notes: '',
      steps: [],
      contacts: [],
    });
  }
  await page.reload();
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  const sent = rows.filter({ hasText: 'Harbour Pilot' });
  await expect(sent).toContainText('In your applications, at Screening');
  await sent.hover();
  await expect(sent.getByRole('link', { name: /^Apply/u })).toHaveCount(0);
  await expect(sent.getByRole('button', { name: /^Add to queue/u })).toHaveCount(0);
  await expect(
    rows.filter({ hasText: 'Deck Officer' }).getByRole('link', { name: /^Apply/u }),
  ).toBeVisible();

  await sent.getByRole('link', { name: 'Harbour Pilot', exact: true }).click();
  const detail = page.getByRole('article', { name: 'Harbour Pilot' });
  await expect(detail).toContainText('In your applications, at Screening');
  await detail.getByRole('link', { name: 'Open it: Harbour Pilot' }).click();
  await expect(page).toHaveURL(/#\/applications\/record-1$/u);
  await expect(page.getByRole('article', { name: 'Harbour Pilot' })).toContainText('Screening');
});
