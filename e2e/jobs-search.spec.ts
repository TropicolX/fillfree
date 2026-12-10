import { expect, test } from './fixtures';
import { putRecord } from './storage';

/*
 * The Jobs page's search on the built dashboard: it finds jobs by what's typed and the filters
 * chosen, and the page's address keeps it, so a reload opens on the same search and back leaves
 * the page rather than stepping through what was typed.
 */

/** A made-up job as the feed keeps one from an employer's board. */
const job = (at: number, title: string, more: Record<string, unknown> = {}) => ({
  id: `job-${String(at)}`,
  createdAt: at,
  updatedAt: at,
  source: 'greenhouse',
  sourceId: `practice-studio/${String(at)}`,
  title,
  company: 'Practice Studio',
  place: 'Oslo, Norway',
  listing: `https://job-boards.greenhouse.io/practice-studio/jobs/${String(at)}`,
  application: { state: 'unknown' },
  alsoOn: [],
  ...more,
});

const JOBS = [
  job(3, 'Harbour Pilot', { workplace: 'remote' }),
  job(2, 'Harbour Pilot Trainee', { workplace: 'onsite' }),
  job(1, 'Deck Officer', { workplace: 'remote' }),
];

test('the Jobs page finds jobs as asked, keeps the search over a reload, and back leaves it', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  for (const each of JOBS) await putRecord(page, 'fillfree', 'jobs', each);
  await page
    .getByRole('navigation', { name: 'fillfree' })
    .getByRole('link', { name: 'Jobs' })
    .click();
  const count = (words: string) => page.getByRole('paragraph').getByText(words, { exact: true });
  await expect(count('3 jobs')).toBeVisible();

  await page.getByRole('textbox', { name: 'Role or company' }).fill('pilot');
  await page
    .getByRole('search')
    .getByRole('button', { name: /Way of working/ })
    .click();
  await page.getByRole('option', { name: 'Remote' }).click();
  await expect(count('1 of 3 jobs')).toBeVisible();
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Harbour Pilot');
  await expect(page).toHaveURL(/#\/jobs\?role=pilot&work=remote$/);

  await page.reload();
  await expect(count('1 of 3 jobs')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Role or company' })).toHaveValue('pilot');
  await expect(page.getByRole('search').getByRole('button', { name: /Remote/ })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/#\/applications$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Applications');
});
