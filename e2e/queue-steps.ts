import type { Page, Worker } from '@playwright/test';
import { RESUME_ALARM } from '../src/background/queue-allowance';
import { expect } from './fixtures';
import { test as agentTest } from './agent-setup';
import { answerStandInBoard, GREENHOUSE } from './sites';
import { joinedArgs, serveStandIns, type StandInServer } from './stand-in-server';
import { putRecord } from './storage';

/*
 * What the queue's end-to-end proofs share: the agent's setup with the Greenhouse stand-in served
 * under its real host for the tabs the queue opens itself, and its board's API answered with the
 * page's open questions; its jobs lined up as rows, and the rows read back.
 */

export const test = agentTest.extend<{ sites: StandInServer; standInBoard: undefined }>({
  // Playwright's fixture syntax needs the empty pattern: this fixture depends on no other fixture.
  // eslint-disable-next-line no-empty-pattern
  sites: async ({}, use) => {
    const sites = await serveStandIns([GREENHOUSE]);
    await use(sites);
    await sites.close();
  },
  browserArgs: async ({ openRouter, sites }, use) => {
    await use(joinedArgs(openRouter.browserArgs, sites.browserArgs));
  },
  // The stand-in's board says what its page asks, as Greenhouse's does: so the queue's step reads
  // its open questions before the start, and no run stops for one it never read.
  standInBoard: [
    async ({ context }, use) => {
      await answerStandInBoard(context);
      await use(undefined);
    },
    { auto: true },
  ],
});

/** A queue's application, as its row is kept: one of the stand-in board's jobs. */
export const queued = (job: number) => ({
  id: `queued-${String(job).padStart(2, '0')}`,
  createdAt: 1_000 + job,
  updatedAt: 1_000 + job,
  address: `${GREENHOUSE.origin}/practice-studio/jobs/${String(4100 + job)}`,
  title: `Harbour Pilot ${String(job)}`,
  state: 'waiting',
});

/**
 * Lines up applications from one of fillfree's pages, as "Add to queue" does, and opens the
 * Applications page, where the queue starts.
 */
export async function lineUpOnly(page: Page, jobs: number[]) {
  for (const job of jobs) await putRecord(page, 'fillfree', 'queue', queued(job));
  const applications = new URL(page.url());
  applications.hash = '/applications';
  await page.goto(applications.href);
  // Written past Dexie, which a page's live reads don't hear of, and a read cached before them
  // would stand: the page is read afresh.
  await page.reload();
}

/**
 * Presses "Start applying" once the step above it has read what the applications ask, as a person
 * presses it once it stays put: what the step asks comes in above the button as its reading ends
 * and moves it down, so a press meanwhile lands where the button was.
 */
export async function startApplying(page: Page) {
  const start = page.getByRole('button', { name: 'Start applying' });
  await expect(start).toBeVisible();
  await expect(page.getByRole('region', { name: 'Applying for you' })).toHaveAttribute(
    'aria-busy',
    'false',
    { timeout: 15_000 },
  );
  await start.click();
}

/** Lines up applications, then starts the queue as a person does: "Start applying". */
export async function lineUp(page: Page, jobs: number[]) {
  await lineUpOnly(page, jobs);
  await startApplying(page);
}

export interface Row {
  title: string;
  state: string;
  why?: string;
  /** Not run again before this, as it waits out a rate limit in its tab. */
  notBefore?: number;
  tabId?: number;
  windowId?: number;
  askedOf?: string[];
  unreadOf?: string[];
}

/** The queue's rows, read from one of fillfree's pages, which wakes nothing. */
export const rowsOf = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Row[]>((done, failed) => {
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => {
          failed(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const all = db.transaction('queue').objectStore('queue').getAll();
          all.onsuccess = () => {
            done(all.result as Row[]);
            db.close();
          };
        };
      }),
  );

/**
 * Each application waiting out a rate limit, its wait cut short: its row's `notBefore` moved to
 * now, and the queue's one-off alarm set to go off now (`RESUME_ALARM`), so the background looks
 * at the queue at once, not at its next minute's alarm. An unpacked extension's alarm may go off at
 * once. Gives how long each had left, by its title, from one of fillfree's pages.
 */
export const skipWaits = (page: Page) =>
  page.evaluate(
    (alarm) =>
      new Promise<Record<string, number>>((done, failed) => {
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => {
          failed(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const rows = db.transaction('queue', 'readwrite').objectStore('queue');
          const all = rows.getAll();
          const left: Record<string, number> = {};
          all.onsuccess = () => {
            const now = Date.now();
            for (const row of all.result as (Row & { id: string })[]) {
              if ((row.notBefore ?? 0) <= now) continue;
              left[row.title] = (row.notBefore ?? 0) - now;
              rows.put({ ...row, notBefore: now });
            }
          };
          rows.transaction.oncomplete = () => {
            db.close();
            if (Object.keys(left).length > 0)
              void chrome.alarms.create(alarm, { when: Date.now() });
            done(left);
          };
        };
      }),
    RESUME_ALARM,
  );

/**
 * Stops fillfree's service worker, as the browser does to one it puts to sleep: by its version,
 * from one of fillfree's pages.
 */
export async function stopWorker(page: Page, worker: Worker) {
  const devTools = await page.context().newCDPSession(page);
  const statuses: { versionId: string; scriptURL: string; runningStatus: string }[] = [];
  devTools.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
    statuses.push(...versions);
  });
  await devTools.send('ServiceWorker.enable');
  const status = () => statuses.findLast(({ scriptURL }) => scriptURL === worker.url());
  await expect.poll(() => status()?.runningStatus).toBe('running');
  await devTools.send('ServiceWorker.stopWorker', { versionId: status()?.versionId ?? '' });
  await expect.poll(() => status()?.runningStatus).toBe('stopped');
  await devTools.detach();
}

/** The queue's tabs on the stand-in board, as Playwright has them. */
export const queueTabs = (page: Page) =>
  page
    .context()
    .pages()
    .filter((each) => each.url().includes('/practice-studio/jobs/'));

/** Waits until nothing in the queue is waiting or under way. */
export const settled = (page: Page) =>
  expect
    .poll(
      async () =>
        (await rowsOf(page)).filter(({ state }) => state === 'waiting' || state === 'running')
          .length,
      { timeout: 120_000, intervals: [500] },
    )
    .toBe(0);
