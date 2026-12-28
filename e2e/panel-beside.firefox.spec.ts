import { EXTENSION_ORIGIN, expect, test } from './firefox/fixtures';
import { FIXTURE_ORIGIN } from './server';

/* Firefox's sidebar opens with the page a press leads to, as Chrome's side panel does. */

const JOB = JSON.stringify({
  id: 'job-1',
  createdAt: 1,
  updatedAt: 1,
  source: 'hn',
  sourceId: '1',
  title: 'Harbour Pilot',
  company: 'Practice Studio',
  place: 'Ystad, Sweden',
  listing: 'https://news.ycombinator.com/item?id=1',
  listed: ['hn|1'],
  application: {
    state: 'found',
    // A board whose form's address isn't made from its posting, so "Apply" goes to the one kept.
    posting: { board: 'workday', company: 'practice-studio', job: '1', applying: true },
    address: `${FIXTURE_ORIGIN}/`,
    from: 'lookup',
    at: 1,
  },
  alsoOn: [],
});

const keep = `new Promise((resolve, reject) => {
  const opening = indexedDB.open('fillfree');
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const change = opening.result.transaction('jobs', 'readwrite');
    change.objectStore('jobs').put(${JOB});
    change.oncomplete = () => { opening.result.close(); resolve(true); };
    change.onerror = () => reject(change.error);
  };
})`;

test('“Apply” opens the sidebar with the job’s page', async ({ extension: { firefox } }) => {
  const first = await firefox.open(`${EXTENSION_ORIGIN}/dashboard.html#/settings`);
  await expect
    .poll(() => firefox.evaluate<number>(first, "document.querySelectorAll('h1').length"))
    .toBeGreaterThan(0);
  await firefox.evaluate(first, keep);

  const jobs = await firefox.open(`${EXTENSION_ORIGIN}/dashboard.html#/jobs/job-1`);
  const sidebar = () => firefox.evaluate<boolean>(jobs, 'browser.sidebarAction.isOpen({})');
  await expect
    .poll(() => firefox.evaluate<string>(jobs, 'document.body.innerText'))
    .toContain('Apply');
  expect(await sidebar()).toBe(false);

  await firefox.press(jobs, 'Apply');

  await expect.poll(sidebar).toBe(true);
  await expect
    .poll(async () => (await firefox.tabs()).map(({ url }) => url))
    .toContain(`${FIXTURE_ORIGIN}/`);

  // Kept with the tab, for the sidebar to name the job while its page loads.
  await expect
    .poll(async () =>
      Object.values(
        await firefox.evaluate<Record<string, { job?: unknown } | undefined>>(
          jobs,
          'browser.storage.session.get(null)',
        ),
      ).map((kept) => kept?.job),
    )
    .toContainEqual({
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      address: `${FIXTURE_ORIGIN}/`,
    });
});
