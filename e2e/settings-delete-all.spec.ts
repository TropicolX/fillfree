import type { Page } from '@playwright/test';
import { keyName } from '../src/ai/connection';
import { REQUIRED_HOSTS } from '../src/permissions/hosts';
import { DB_NAME } from '../src/storage/db';
import { SECRETS_DB_NAME } from '../src/secrets/secret-store';
import { expect, test } from './fixtures';
import { markEveryStore, readStore, recordCounts } from './storage';

/* Settings' "Delete all my data" (SPEC 4.13 and 2.5), in the built extension. */

/**
 * The alarms fillfree sets, as `src/background/` names them (`FEED_ALARM`, `BOARD_ALARM`,
 * `STARTUP_JOBS_ALARM`, `CALENDARS_ALARM`, `QUEUE_ALARM`, `RESUME_ALARM`, `REMINDER_ALARM`).
 * Written out: those modules reach the UI's style sheets, which this folder's type check doesn't
 * read. A name changed there fails this test rather than drift.
 */
const FEED_ALARM = 'feed-refresh';
const BOARD_ALARM = 'board-refresh';
const STARTUP_JOBS_ALARM = 'startup-jobs';
const CALENDARS_ALARM = 'calendars-read';
const QUEUE_ALARM = 'queue-tick';
const RESUME_ALARM = 'fillfree-queue-resume';
const REMINDER_ALARM = 'next-step-reminders';

/** Made up, and in no real key's shape past how OpenRouter's keys start. */
const KEY = 'sk-or-key-for-a-stand-in-not-real';

/**
 * Saves a key as fillfree's secret store does. Nothing has made that database before a first key,
 * so it's made here as Dexie makes it: its version 1 is IndexedDB's 10.
 */
function keepSecret(page: Page, name: string, value: string): Promise<void> {
  return page.evaluate(
    ({ database, name, value }) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open(database, 10);
        opening.onupgradeneeded = () => {
          opening.result.createObjectStore('secrets', { keyPath: 'name' });
        };
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const writing = db.transaction('secrets', 'readwrite');
          writing.objectStore('secrets').put({ name, value });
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
    { database: SECRETS_DB_NAME, name, value },
  );
}

/** Everything fillfree can keep outside its two databases, read from one of its pages. */
function keptElsewhere(page: Page) {
  return page.evaluate(async () => ({
    local: await chrome.storage.local.get(null),
    session: await chrome.storage.session.get(null),
    alarms: (await chrome.alarms.getAll()).map(({ name }) => name),
    notifications: Object.keys(await chrome.notifications.getAll()),
    pageStorage: localStorage.length + sessionStorage.length,
    sites: (await chrome.permissions.getAll()).origins ?? [],
  }));
}

test('“Delete all my data” leaves nothing fillfree kept, and it starts again at its welcome', async ({
  page,
  extensionId,
}) => {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/privacy`);
  const section = page.getByRole('region', { name: 'Your data' });
  await expect(section.getByRole('button', { name: 'Delete all my data' })).toBeVisible();

  // Something in every place fillfree keeps things: a record in each of its database's tables, a
  // key, a value in the extension's storage and the page's, the feed's alarm, and a notification.
  await markEveryStore(page, DB_NAME, 'kept');
  await keepSecret(page, keyName('openrouter'), KEY);
  await page.evaluate(
    async ({ queueAlarm, resumeAlarm }) => {
      await chrome.storage.local.set({ kept: true });
      await chrome.storage.session.set({ kept: true });
      localStorage.setItem('kept', 'yes');
      sessionStorage.setItem('kept', 'yes');
      await chrome.alarms.create(queueAlarm, { periodInMinutes: 60 });
      await chrome.alarms.create(resumeAlarm, { when: Date.now() + 3_600_000 });
      await chrome.notifications.create('kept', {
        type: 'basic',
        iconUrl: chrome.runtime.getManifest().icons?.['128'] ?? '',
        title: 'fillfree',
        message: 'Kept till everything goes.',
      });
    },
    { queueAlarm: QUEUE_ALARM, resumeAlarm: RESUME_ALARM },
  );
  const tables = await recordCounts(page, DB_NAME);
  expect(Object.keys(tables).length).toBeGreaterThan(0);
  expect(Object.values(tables).every((count) => count > 0)).toBe(true);
  expect(await recordCounts(page, SECRETS_DB_NAME)).toEqual({ secrets: 1 });
  // The feed's refresh, the calendars' read and the reminders', which the background sets as it
  // starts, and the queue's two.
  await expect
    .poll(async () => [...(await keptElsewhere(page)).alarms].sort())
    .toEqual(
      [
        FEED_ALARM,
        BOARD_ALARM,
        STARTUP_JOBS_ALARM,
        CALENDARS_ALARM,
        REMINDER_ALARM,
        RESUME_ALARM,
        QUEUE_ALARM,
      ].sort(),
    );
  expect(await keptElsewhere(page)).toMatchObject({
    local: { kept: true },
    session: { kept: true },
    notifications: ['kept'],
    pageStorage: 2,
  });

  await section.getByRole('button', { name: 'Delete all my data' }).click();
  await page
    .getByRole('dialog', { name: 'Delete all your data?' })
    .getByRole('button', { name: 'Delete everything' })
    .click();

  // fillfree starts again, as if just installed.
  await expect(page).toHaveURL(/\/onboarding\.html/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'finds the jobs. fills the forms. all free.',
  );

  // And nothing it kept is left: every table empty, no key, and nothing anywhere else. What's
  // there is the welcome's own, written as it opens: where onboarding is, and the day's count of
  // the welcome reached, as a fresh install counts it.
  await expect.poll(() => readStore(page, DB_NAME, 'settings')).toEqual(['onboardingStep']);
  expect(await readStore(page, DB_NAME, 'settings', 'onboardingStep')).toEqual({
    key: 'onboardingStep',
    value: 'welcome',
  });
  await expect
    .poll(() => readStore(page, DB_NAME, 'countedOnce'))
    .toEqual(['setup reached: welcome']);
  const [day] = (await readStore(page, DB_NAME, 'totals')) as string[];
  expect(await readStore(page, DB_NAME, 'totals', day)).toEqual({
    day,
    counts: { 'setup reached: welcome': 1 },
  });
  expect(await recordCounts(page, DB_NAME)).toEqual({
    ...Object.fromEntries(Object.keys(tables).map((table) => [table, 0])),
    settings: 1,
    countedOnce: 1,
    totals: 1,
  });
  const secrets = await recordCounts(page, SECRETS_DB_NAME);
  expect(Object.values(secrets).filter((count) => count > 0)).toEqual([]);
  const left = await keptElsewhere(page);
  expect({ ...left, alarms: [...left.alarms].sort(), sites: [...left.sites].sort() }).toEqual({
    local: {},
    session: {},
    // The feed's refresh, the job board's, the calendars' read and the reminders' stay, as a fresh
    // install has them; the queue's are gone.
    alarms: [FEED_ALARM, BOARD_ALARM, STARTUP_JOBS_ALARM, CALENDARS_ALARM, REMINDER_ALARM].sort(),
    notifications: [],
    pageStorage: 0,
    // Only the sites it needs from install: a site allowed later is asked for in the browser's own
    // prompt, which a test can't press, so delete-all.test.ts proves that step.
    sites: REQUIRED_HOSTS.map((host) => host.pattern).sort(),
  });
});
