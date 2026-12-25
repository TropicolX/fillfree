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
  listing: `${FIXTURE_ORIGIN}/`,
  // Looked for on the boards and not there, so the way on is its listing.
  application: { state: 'missing', at: 1 },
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

test('“Open the listing” opens the sidebar with the job’s page', async ({
  extension: { firefox },
}) => {
  const first = await firefox.open(`${EXTENSION_ORIGIN}/dashboard.html#/settings`);
  await expect
    .poll(() => firefox.evaluate<number>(first, "document.querySelectorAll('h1').length"))
    .toBeGreaterThan(0);
  await firefox.evaluate(first, keep);

  const jobs = await firefox.open(`${EXTENSION_ORIGIN}/dashboard.html#/jobs/job-1`);
  const sidebar = () => firefox.evaluate<boolean>(jobs, 'browser.sidebarAction.isOpen({})');
  await expect
    .poll(() => firefox.evaluate<string>(jobs, 'document.body.innerText'))
    .toContain('Open the listing');
  expect(await sidebar()).toBe(false);

  await firefox.press(jobs, 'Open the listing');

  await expect.poll(sidebar).toBe(true);
  await expect
    .poll(async () => (await firefox.tabs()).map(({ url }) => url))
    .toContain(`${FIXTURE_ORIGIN}/`);
});
