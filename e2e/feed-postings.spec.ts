import { expect, test } from './fixtures';
import { answerBoards } from './sites';
import { putRecord, readStore } from './storage';

/*
 * The feed's refresh keeps each job's posting where its source's list gives one, read in the
 * offscreen document, as Chrome's background has no HTML parser.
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
