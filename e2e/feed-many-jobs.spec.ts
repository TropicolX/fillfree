import type { Page } from '@playwright/test';
import { putSetting } from './onboarding-steps';
import { expect, test } from './fixtures';
import {
  BETWEEN_KEYS,
  FOUND,
  TURNED_WITHIN,
  framesScrolling,
  slowAndTimed,
  slowest,
  slowestTurn,
} from './press-times';
import { putRecord } from './storage';

/*
 * The Jobs page with 6,000 jobs, each with its posting kept and a profile in use, so each row
 * drawn works out its fit. Timed on a processor slowed four times, as an ordinary laptop is next
 * to the machines this runs on: each key typed into the search and each filter chosen shows its
 * answer within 200 ms, and a page turned shows within 300, scrolling with its frames on time.
 */

const COUNT = 6000;
/** How long a press may take to show its answer before it feels slow. */
const ANSWERED_WITHIN = 200;

/** A profile as the profiles table keeps one, so the rows have fits to work out. */
const PROFILE = {
  id: 'profile-for-pilotage',
  createdAt: 1,
  updatedAt: 1,
  name: 'Pilotage roles',
  contact: {
    fullName: 'Linnea Haverkamp',
    email: '',
    phone: '',
    location: { city: 'Ystad', region: '', country: 'Sweden', postalCode: '' },
  },
  headline: 'Harbour pilot',
  summary: '',
  links: [],
  experience: [],
  education: [],
  skills: [
    { id: 'skill-1', name: 'Tidal modelling', category: '' },
    { id: 'skill-2', name: 'Route planning', category: '' },
  ],
  projects: [],
  certifications: [],
  languages: [],
};

/** Made-up jobs, and their postings, written in one go from the page: varied as a feed is. */
function keepJobs(page: Page, count: number) {
  return page.evaluate(
    (count) =>
      new Promise<void>((resolve, reject) => {
        const TITLES = ['Harbour Pilot', 'Deck Officer', 'Fleet Planner', 'Senior Deckhand'];
        const COMPANIES = ['Harbour Ferries', 'Northwind Freight', 'Practice Studio'];
        const PLACES = ['Ystad, Sweden', 'Malmö, Sweden', 'Oslo, Norway', 'Anywhere', ''];
        const SOURCES = ['greenhouse', 'lever', 'ashby', 'remote-ok', 'himalayas'];
        const WORK = ['remote', 'hybrid', 'onsite', undefined];
        const DAY = 24 * 60 * 60 * 1000;
        const now = Date.now();
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const writing = db.transaction(['jobs', 'postings'], 'readwrite');
          for (let at = 0; at < count; at += 1) {
            const source = SOURCES[at % SOURCES.length] ?? 'lever';
            const sourceId = `company-${String(at % 97)}/${String(at)}`;
            const work = WORK[at % WORK.length];
            writing.objectStore('jobs').put({
              id: `job-${String(at)}`,
              createdAt: at + 1,
              updatedAt: at + 1,
              source,
              sourceId,
              // By a title of its own, as the list has one row for a company's with the same.
              title: `${TITLES[at % TITLES.length] ?? ''}${at % 3 === 0 ? ' II' : ''} ${String(at)}`,
              company: COMPANIES[at % COMPANIES.length] ?? '',
              place: PLACES[at % PLACES.length] ?? '',
              listing: `https://example.com/${source}/${String(at)}`,
              application: { state: 'unknown' },
              alsoOn: [],
              listed: [`${source}|${sourceId}`],
              ...(work === undefined ? {} : { workplace: work }),
              postedAt: now - (at % 40) * DAY,
              ...(at % 2 === 0
                ? { pay: { currency: 'SEK', min: 40_000 + at, max: 60_000 + at, per: 'year' } }
                : {}),
            });
            writing.objectStore('postings').put({
              jobId: `job-${String(at)}`,
              from: `${source}|${sourceId}`,
              stamp: '0'.repeat(64),
              reader: 2,
              parts: [
                {
                  headings: [],
                  lines: ['We bring ships in and out of the harbour at every hour.'],
                },
                {
                  headings: ['What you bring'],
                  lines: ['Tidal modelling', 'Route planning', 'ECDIS', 'Fluent Norwegian'],
                  items: [0, 1, 2, 3],
                },
              ],
            });
          }
          writing.oncomplete = () => {
            db.close();
            resolve();
          };
          writing.onerror = () => {
            db.close();
            reject(new Error(String(writing.error)));
          };
        };
      }),
    count,
  );
}

test('the Jobs page answers each key and filter within 200 ms and turns the pages of 6,000 jobs, on a slower processor @timed', async ({
  page,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await keepJobs(page, COUNT);
  await slowAndTimed(page);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await page.reload();
  const count = (words: string) => page.getByRole('paragraph').getByText(words, { exact: true });
  await expect(count('6,000 jobs')).toBeVisible();
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  await expect(rows.first().getByText(/^Fit \d+ of 100/)).toBeVisible();

  const role = page.getByRole('textbox', { name: 'Role or company' });
  await role.click();
  await slowest(page, []);
  // The first key is the search's first: what's read of each job is worked out then.
  await page.keyboard.type('harbour pilot', { delay: BETWEEN_KEYS });
  await expect(count('1,500 of 6,000 jobs')).toBeVisible();
  expect(await slowest(page, ['keydown', 'keyup', FOUND])).toBeLessThan(ANSWERED_WITHIN);

  await role.fill('');
  await expect(count('6,000 jobs')).toBeVisible();
  await slowest(page, []);
  await page
    .getByRole('group', { name: 'Filters' })
    .getByRole('button', { name: /Way of working/ })
    .click();
  await page.getByRole('option', { name: 'Remote', exact: true }).click();
  await expect(count('1,500 of 6,000 jobs')).toBeVisible();
  const kinds = ['pointerdown', 'pointerup', 'click', FOUND];
  expect(await slowest(page, kinds)).toBeLessThan(ANSWERED_WITHIN);
  await page
    .getByRole('group', { name: 'Filters' })
    .getByRole('button', { name: /^Remote/ })
    .click();
  await page.getByRole('option', { name: 'Any way of working' }).click();
  await expect(count('6,000 jobs')).toBeVisible();

  // Every frame timed down a page of the list and up. At 60 frames a second a frame is 16.7 ms:
  // nearly all on time, and none long enough to see.
  const frames = await framesScrolling(page, 2_400);
  expect(frames[Math.floor(frames.length * 0.95)]).toBeLessThan(25);
  expect(frames.at(-1)).toBeLessThan(100);

  // Each page shows soon after its press, and the far end of the list is one press away.
  expect(await slowestTurn(page, ['Next', '3', 'Next'])).toBeLessThan(TURNED_WITHIN);
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: '240' }).click();
  await expect(rows.last()).toHaveAttribute('aria-posinset', '6000');
});
