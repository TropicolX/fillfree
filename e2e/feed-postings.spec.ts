import { STARTER_EMPLOYERS } from '../src/feed/starter';
import { expect, test } from './fixtures';
import { putSetting, storedSetting } from './onboarding-steps';
import { answerBoards } from './sites';
import { putRecord, readStore } from './storage';

/*
 * The feed's refresh reads the sources that are the person's, and keeps each job's posting where its
 * source's list gives one, read in the offscreen document, as Chrome's background has no HTML
 * parser.
 */

const LEVER = 'https://api.lever.co/v0/postings/practice-studio?mode=json';
const JOB = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';

test('the feed’s refresh keeps a job’s posting from its board’s list, read off-screen', async ({
  context,
  page,
  extensionId,
}) => {
  await answerBoards(context, {
    [LEVER]: [
      {
        id: JOB,
        text: 'Harbour Pilot',
        categories: { location: 'Oslo, Norway' },
        description: '<p>Bring ships into the harbour.</p>',
        lists: [{ text: 'What you bring:', content: '<li>A pilotage licence</li>' }],
        additional: '',
      },
    ],
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'settings', {
    key: 'feedEmployers',
    value: [{ board: 'lever', name: 'practice-studio', company: 'Practice Studio' }],
  });
  // The feed's alarm, rung now rather than at its first minute.
  await page.evaluate(() => chrome.alarms.create('feed-refresh', { when: Date.now() }));

  // The jobs whose posting is kept, by their ids.
  const kept = async () =>
    ((await readStore(page, 'fillfree', 'postings')) as string[] | undefined) ?? [];
  await expect.poll(async () => (await kept()).length, { timeout: 15_000 }).toBe(1);
  const [jobId = ''] = await kept();
  expect(await readStore(page, 'fillfree', 'postings', jobId)).toMatchObject({
    jobId,
    from: `lever|practice-studio/${JOB}`,
    parts: [
      { headings: [], lines: ['Bring ships into the harbour.'] },
      { headings: ['What you bring'], lines: ['A pilotage licence'] },
    ],
  });
  expect(await readStore(page, 'fillfree', 'jobs', jobId)).toMatchObject({
    title: 'Harbour Pilot',
    company: 'Practice Studio',
  });
});

test('the feed’s refresh fetches a Greenhouse job’s posting apart, and keeps it with when it changed', async ({
  context,
  page,
  extensionId,
}) => {
  const list = 'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs';
  await answerBoards(context, {
    [list]: {
      jobs: [
        {
          id: 4417702,
          title: 'Deck Officer',
          location: { name: 'Oslo, Norway' },
          updated_at: '2026-12-09T10:00:00-05:00',
        },
      ],
    },
    // Greenhouse gives a posting's markup escaped.
    [`${list}/4417702`]: {
      content: '<h3>What you bring</h3><ul><li>A watchkeeping certificate</li></ul>'
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;'),
    },
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'settings', {
    key: 'feedEmployers',
    value: [{ board: 'greenhouse', name: 'practice-studio', company: 'Practice Studio' }],
  });
  await page.evaluate(() => chrome.alarms.create('feed-refresh', { when: Date.now() }));

  const kept = async () =>
    ((await readStore(page, 'fillfree', 'postings')) as string[] | undefined) ?? [];
  await expect.poll(async () => (await kept()).length, { timeout: 15_000 }).toBe(1);
  const [jobId = ''] = await kept();
  expect(await readStore(page, 'fillfree', 'postings', jobId)).toMatchObject({
    from: 'greenhouse|practice-studio/4417702',
    revision: '2026-12-09T10:00:00-05:00',
    parts: [{ headings: ['What you bring'], lines: ['A watchkeeping certificate'] }],
  });
});

test('the feed reads the employers it starts with only while the job board is off', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  /** The sources read at the feed's next turn, rung now. */
  const readNow = async () => {
    await putSetting(page, 'feedReadAt', {});
    await page.evaluate(() => chrome.alarms.create('feed-refresh', { when: Date.now() }));
    // Remote OK is read last.
    const read = async () => Object.keys((await storedSetting(page, 'feedReadAt')) as object);
    await expect.poll(read, { timeout: 15_000 }).toContain('remote-ok');
    return (await read()).length;
  };
  // Hacker News' jobs, its thread and Remote OK.
  expect(await readNow()).toBe(3);
  await putSetting(page, 'boardPlaces', []);
  expect(await readNow()).toBe(3 + STARTER_EMPLOYERS.length);
});

test('an employer added in Settings has its jobs in the feed at once, before the feed’s next turn', async ({
  context,
  page,
  extensionId,
}) => {
  await answerBoards(context, {
    [LEVER]: [
      {
        id: JOB,
        text: 'Harbour Pilot',
        categories: { location: 'Oslo, Norway' },
        description: '<p>Bring ships into the harbour.</p>',
        lists: [],
        additional: '',
      },
    ],
  });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'settings', { key: 'feedEmployers', value: [] });
  // No turn comes by itself.
  await page.evaluate(() => chrome.alarms.clear('feed-refresh'));

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/jobs`);
  await page.getByLabel('Add an employer').fill('jobs.lever.co/practice-studio');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(
    page.getByRole('list', { name: 'Employers in your feed' }).getByRole('listitem'),
  ).toHaveCount(1);

  await page
    .getByRole('navigation', { name: 'fillfree' })
    .getByRole('link', { name: /^Jobs/ })
    .click();
  await expect(page.getByText('Harbour Pilot').first()).toBeVisible({ timeout: 15_000 });
});
