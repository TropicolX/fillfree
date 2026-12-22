import type { Page } from '@playwright/test';
import { putSetting } from './onboarding-steps';
import { expect, test } from './fixtures';
import { putRecord } from './storage';

/*
 * The Jobs page with 6,000 jobs, each with its posting kept and a profile in use, so each row
 * drawn works out its fit. Timed on a processor slowed four times, as an ordinary laptop is next
 * to the machines this runs on: each key typed into the search and each filter chosen shows its
 * answer within 200 ms, and the list scrolls end to end with its frames on time.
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
              title: `${TITLES[at % TITLES.length] ?? ''}${at % 3 === 0 ? ' II' : ''}`,
              company: COMPANIES[at % COMPANIES.length] ?? '',
              place: PLACES[at % PLACES.length] ?? '',
              listing: `https://example.com/${source}/${String(at)}`,
              application: { state: 'unknown' },
              alsoOn: [],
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

/** What the page has heard since last asked: each press, and how long until its answer showed. */
interface Heard {
  presses: { name: string; duration: number }[];
}

test('the Jobs page answers each key and filter within 200 ms and scrolls 6,000 jobs on time, on a slower processor @timed', async ({
  page,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  await putRecord(page, 'fillfree', 'profiles', PROFILE);
  await putSetting(page, 'profileInUse', PROFILE.id);
  await keepJobs(page, COUNT);
  // The browser's own timing of each press: from the key or click to the frame that shows its
  // answer.
  await page.addInitScript(() => {
    const heard: Heard = { presses: [] };
    Object.assign(window, { heard });
    new PerformanceObserver((list) => {
      for (const { name, duration } of list.getEntries()) heard.presses.push({ name, duration });
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/jobs`);
  await page.reload();
  const count = (words: string) => page.getByRole('paragraph').getByText(words, { exact: true });
  await expect(count('6,000 jobs')).toBeVisible();
  const rows = page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');
  await expect(rows.first().getByText(/^Fit \d+ of 100/)).toBeVisible();

  /** The slowest press of these kinds since last asked, in milliseconds. */
  const slowest = (kinds: readonly string[]) =>
    page.evaluate((kinds) => {
      const { heard } = window as unknown as { heard: Heard };
      const took = heard.presses.filter(({ name }) => kinds.includes(name));
      heard.presses = [];
      return Math.max(0, ...took.map(({ duration }) => duration));
    }, kinds);

  const role = page.getByRole('textbox', { name: 'Role or company' });
  await role.click();
  await slowest([]);
  // The first key is the search's first: what's read of each job is worked out then.
  await page.keyboard.type('harbour pilot', { delay: 150 });
  await expect(count('1,500 of 6,000 jobs')).toBeVisible();
  expect(await slowest(['keydown', 'keyup'])).toBeLessThan(ANSWERED_WITHIN);

  await role.fill('');
  await expect(count('6,000 jobs')).toBeVisible();
  await slowest([]);
  await page
    .getByRole('group', { name: 'Filters' })
    .getByRole('button', { name: /Way of working/ })
    .click();
  await page.getByRole('option', { name: 'Remote' }).click();
  await expect(count('1,500 of 6,000 jobs')).toBeVisible();
  expect(await slowest(['pointerdown', 'pointerup', 'click'])).toBeLessThan(ANSWERED_WITHIN);
  await page
    .getByRole('group', { name: 'Filters' })
    .getByRole('button', { name: /^Remote/ })
    .click();
  await page.getByRole('option', { name: 'Any way of working' }).click();
  await expect(count('6,000 jobs')).toBeVisible();

  // End to end as a wheel would, timing every frame: each row drawn as it comes near the screen.
  await page.mouse.move(640, 600);
  await page.evaluate(() => {
    const drawn: number[] = [];
    let last = performance.now();
    const tick = (at: number) => {
      drawn.push(at - last);
      last = at;
      if (drawn.length < 100_000 && !(window as unknown as { scrolled?: true }).scrolled) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
    // Not `frames`, which every window has already.
    Object.assign(window, { drawn });
  });
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let down = 0; down < height; down += 3000) {
    await page.mouse.wheel(0, 3000);
    await page.waitForTimeout(16);
  }
  await expect(rows.last()).toHaveAttribute('aria-posinset', '6000');
  const frames = await page.evaluate(() => {
    Object.assign(window, { scrolled: true });
    return (window as unknown as { drawn: number[] }).drawn;
  });
  const sorted = frames.slice(1).sort((one, other) => one - other);
  // At 60 frames a second a frame is 16.7 ms: nearly all on time, and none long enough to see.
  expect(sorted[Math.floor(sorted.length * 0.95)]).toBeLessThan(25);
  expect(sorted.at(-1)).toBeLessThan(100);
});
