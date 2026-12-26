import { expect, test } from './fixtures';
import { answerBoards } from './sites';

/*
 * The feed's refresh runs in the background from a minute after the browser starts (SPEC 4.3).
 * In a test, no source it reads reaches the real site: each answers "Not Found" from the test's
 * own routes, which reach the extension's service worker.
 */

const ASKED = [
  'https://boards-api.greenhouse.io/v1/boards/practice-studio/jobs',
  'https://api.lever.co/v0/postings/practice-studio?mode=json',
  'https://api.eu.lever.co/v0/postings/practice-studio?mode=json',
  'https://api.ashbyhq.com/posting-api/job-board/practice-studio?includeCompensation=true',
  'https://apply.workable.com/api/v1/widget/accounts/practice-studio?details=true',
  'https://practice-studio.recruitee.com/api/offers/',
  'https://practice-studio.teamtailor.com/jobs.rss?per_page=1000',
  'https://practice-studio.jobs.personio.de/xml?language=en',
  'https://hacker-news.firebaseio.com/v0/jobstories.json',
  'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10',
  'https://remoteok.com/api',
];

test('no source of the feed reaches the real site from a test’s background', async ({
  serviceWorker,
}) => {
  const statuses = await serviceWorker.evaluate(async (addresses) => {
    const answers = await Promise.all(
      addresses.map(async (address) => (await fetch(address, { credentials: 'omit' })).status),
    );
    return answers;
  }, ASKED);

  expect(statuses).toEqual(ASKED.map(() => 404));
});

test('a test can still answer any board’s API, Workable’s among them', async ({
  context,
  serviceWorker,
}) => {
  const workable = 'https://apply.workable.com/api/v1/widget/accounts/practice-studio?details=true';
  await answerBoards(context, { [workable]: { name: 'Practice Studio', jobs: [] } });

  const status = await serviceWorker.evaluate(
    async (address) => (await fetch(address, { credentials: 'omit' })).status,
    workable,
  );

  expect(status).toBe(200);
});
