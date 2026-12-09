import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { test as agentTest } from './agent-setup';
import { GREENHOUSE } from './sites';
import { joinedArgs, serveStandIns, type StandInServer } from './stand-in-server';
import { putRecord } from './storage';

/*
 * What the queue's end-to-end proofs share: the agent's setup with the Greenhouse stand-in served
 * under its real host for the tabs the queue opens itself, its jobs lined up as rows, and the
 * rows read back.
 */

export const test = agentTest.extend<{ sites: StandInServer }>({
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

/** Lines up applications, then starts the queue as a person does: "Start applying". */
export async function lineUp(page: Page, jobs: number[]) {
  await lineUpOnly(page, jobs);
  await page.getByRole('button', { name: 'Start applying' }).click();
}

export interface Row {
  title: string;
  state: string;
  why?: string;
  /** Not run again before this, as it waits out a rate limit in its tab. */
  notBefore?: number;
  tabId?: number;
  windowId?: number;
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
