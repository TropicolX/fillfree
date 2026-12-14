import { z } from 'zod';
import { mostFor } from '../../worker/src/names';
import { dayOf } from '../app/applications/next-steps';
import { logger } from '../lib/logger';
import type { AppDb } from '../storage/db';
import type { DayTotals } from './totals';

/*
 * Sending the day's totals (SPEC 2.9): once a day, the days before today as one report to the
 * totals Worker. Today's are still being counted, so they wait for tomorrow's report, and a count
 * made while a report is on its way is never in it, or lost with it.
 */

declare global {
  interface ImportMetaEnv {
    /** Vite's build mode, which WXT's types leave out: `release` for the builds that ship. */
    MODE: string;
    /** Where a build that isn't a release sends its totals, where it's given one when it's built. */
    WXT_TOTALS_ADDRESS?: string;
    /** `true` in a build whose totals are off in Chrome and Edge until the person turns them on. */
    WXT_TOTALS_OFF?: string;
  }
}

/** Where a release build sends its totals: fillfree's Worker, `worker/` in this repo. */
export const LIVE_ADDRESS = 'https://totals.fillfree.app/report';

/**
 * Where this build sends its totals: the Worker in a release build. Any other build sends only
 * where it's given an address as it's built (`WXT_TOTALS_ADDRESS`, as the end-to-end test gives
 * its stand-in), and otherwise nowhere, so a build made to work on fillfree or test it never adds
 * to the public totals.
 */
export const totalsAddress = (
  mode: string = import.meta.env.MODE,
  given: string | undefined = import.meta.env.WXT_TOTALS_ADDRESS,
): string | undefined => {
  if (mode === 'release') return LIVE_ADDRESS;
  return given === '' ? undefined : given;
};

/** How long a report sent is kept for settings to show: SPEC 2.9's 30 days. */
const KEPT_FOR = 30 * 24 * 60 * 60 * 1000;

/** What the Worker answers when it refuses a report, as it would refuse the same one again. */
const REFUSED = new Set([400, 413, 415]);

/** A report as the Worker takes it: fillfree's version, the browser, the OS family, the counts. */
export const TotalsReport = z.strictObject({
  version: z.string(),
  browser: z.string(),
  os: z.string(),
  counts: z.record(z.string(), z.number().int().positive()),
});
export type TotalsReport = z.infer<typeof TotalsReport>;

/** A report this browser sent, kept 30 days so settings can show it as it went. */
export const SentReport = z.object({
  sentAt: z.number().int().nonnegative(),
  report: TotalsReport,
});
export type SentReport = z.infer<typeof SentReport>;

export interface SendOptions {
  db: AppDb;
  address: string;
  /** Whether the totals are on, as they're counted. */
  on: () => Promise<boolean>;
  /** The install sending: its version, browser and OS family. */
  about: () => Promise<Omit<TotalsReport, 'counts'>>;
  fetch: (address: string, init: RequestInit) => Promise<Response>;
  now?: () => number;
}

/**
 * Sends the days before today as one report, while the totals are on. Taken, those days are
 * deleted and the report kept 30 days. Refused, they're dropped, as they'd be refused again; not
 * sent for any other reason, they're kept for the next try. Each check, on or off, deletes the
 * reports sent more than 30 days ago. Logs why, and never throws.
 */
export async function sendTotals({
  db,
  address,
  on,
  about,
  fetch,
  now = Date.now,
}: SendOptions): Promise<void> {
  try {
    await forgetOld(db, now());
    if (!(await on())) return;
    const days = await db.totals.where('day').below(dayOf(now())).toArray();
    if (days.length === 0) return;
    const report = TotalsReport.parse({ ...(await about()), counts: summed(days) });
    const sent = days.map(({ day }) => day);

    const response = await fetch(address, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
    });
    if (response.ok) {
      await db.transaction('rw', db.totals, db.sentReports, async () => {
        await db.totals.bulkDelete(sent);
        await db.sentReports.put(SentReport.parse({ sentAt: now(), report }));
      });
      return;
    }
    const why = await response.text().catch(() => '');
    if (REFUSED.has(response.status)) {
      await db.totals.bulkDelete(sent);
      logger.error(`Totals: the Worker refused the report (${String(response.status)})`, why);
      return;
    }
    logger.warn(`Totals: the Worker didn’t take the report (${String(response.status)})`, why);
  } catch (error) {
    logger.warn('Totals: the report wasn’t sent, so its days wait for the next', error);
  }
}

/**
 * The reports this browser sent in the last 30 days, as settings lists them; any older ones are
 * deleted first, so they're gone whether or not anything was sent since.
 */
export function reportsKept(db: AppDb, now: number): Promise<SentReport[]> {
  return db.transaction('rw', db.sentReports, async () => {
    await forgetOld(db, now);
    return db.sentReports.toArray();
  });
}

/** Deletes the reports sent more than 30 days before `now`. */
async function forgetOld(db: AppDb, now: number): Promise<void> {
  await db.sentReports
    .where('sentAt')
    .below(now - KEPT_FOR)
    .delete();
}

/**
 * The days' counts added up, each held to the most one report may add under its name, as the
 * Worker refuses a report with any count past it. Days kept while sends failed can pass it.
 */
function summed(days: readonly DayTotals[]): Record<string, number> {
  const counts = new Map<string, number>();
  for (const day of days) {
    for (const [name, n = 0] of Object.entries(day.counts)) {
      counts.set(name, (counts.get(name) ?? 0) + n);
    }
  }
  return Object.fromEntries(
    [...counts].map(([name, n]) => [name, Math.min(n, mostFor(name) ?? n)] as const),
  );
}
