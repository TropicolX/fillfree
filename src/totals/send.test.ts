import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { mostFor } from '../../worker/src/names';
import { type LogLevel, setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import { LIVE_ADDRESS, reportsKept, type SendOptions, sendTotals, totalsAddress } from './send';
import type { DayTotals } from './totals';

/* Sending the day's totals, over a database of their own, a stand-in Worker and a set clock. */

const opened: AppDb[] = [];
const unsinks: (() => void)[] = [];
afterEach(async () => {
  for (const unsink of unsinks.splice(0)) unsink();
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const fresh = () => {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return db;
};

const logged = () => {
  const lines: { level: LogLevel; message: string; details: unknown[] }[] = [];
  unsinks.push(setLogSink((level, message, details) => lines.push({ level, message, details })));
  return lines;
};

const ADDRESS = 'https://totals.example.test/report';
const DAY = 24 * 60 * 60 * 1000;
// Mid-morning on 14 December, in the device's own time.
const NOW = new Date(2026, 11, 14, 10, 0).getTime();
const ABOUT = { version: '0.1.0', browser: 'chrome', os: 'mac' };

const DAYS: DayTotals[] = [
  { day: '2026-12-12', counts: { 'fills started: Greenhouse': 2, offers: 1 } },
  { day: '2026-12-13', counts: { 'fills started: Greenhouse': 3, 'setup reached: welcome': 1 } },
  { day: '2026-12-14', counts: { interviews: 1 } },
];

/** A stand-in Worker that answers each report as it's told, and keeps what it was sent. */
function worker(
  answer: () => Response | Promise<Response> = () => new Response(null, { status: 204 }),
) {
  const sent: { address: string; init: RequestInit }[] = [];
  const fetch = (address: string, init: RequestInit) => {
    sent.push({ address, init });
    return Promise.resolve(answer());
  };
  const reports = () => sent.map(({ init }) => JSON.parse(init.body as string) as unknown);
  return { fetch, sent, reports };
}

async function send(db: AppDb, options: Partial<SendOptions> & Pick<SendOptions, 'fetch'>) {
  await sendTotals({
    db,
    address: ADDRESS,
    on: () => Promise.resolve(true),
    about: () => Promise.resolve(ABOUT),
    now: () => NOW,
    ...options,
  });
}

describe('sending the totals', () => {
  it('sends the days before today as one report, as JSON, and keeps today’s for tomorrow', async () => {
    const db = fresh();
    await db.totals.bulkPut(DAYS);
    const stand = worker();

    await send(db, { fetch: stand.fetch });

    expect(stand.sent).toHaveLength(1);
    expect(stand.sent[0]?.address).toBe(ADDRESS);
    expect(stand.sent[0]?.init).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    expect(stand.reports()).toEqual([
      {
        ...ABOUT,
        counts: { 'fills started: Greenhouse': 5, offers: 1, 'setup reached: welcome': 1 },
      },
    ]);
    expect(await db.totals.toArray()).toEqual([DAYS[2]]);
  });

  it('keeps each report sent, as it was sent, for settings to show', async () => {
    const db = fresh();
    await db.totals.bulkPut(DAYS);
    const stand = worker();

    await send(db, { fetch: stand.fetch });

    expect(await db.sentReports.toArray()).toEqual([{ sentAt: NOW, report: stand.reports()[0] }]);
  });

  it('sends once a day: again the same day, there’s nothing to send', async () => {
    const db = fresh();
    await db.totals.bulkPut(DAYS);
    const stand = worker();

    await send(db, { fetch: stand.fetch });
    await send(db, { fetch: stand.fetch, now: () => NOW + 8 * 60 * 60 * 1000 });
    expect(stand.sent).toHaveLength(1);

    await send(db, { fetch: stand.fetch, now: () => NOW + DAY });
    expect(stand.reports()[1]).toEqual({ ...ABOUT, counts: { interviews: 1 } });
  });

  it('sends nothing while the totals are off, and keeps nothing as sent', async () => {
    const db = fresh();
    await db.totals.bulkPut(DAYS);
    const stand = worker();

    await send(db, { fetch: stand.fetch, on: () => Promise.resolve(false) });

    expect(stand.sent).toEqual([]);
    expect(await db.sentReports.count()).toBe(0);
  });

  it('sends nothing when nothing was counted before today', async () => {
    const db = fresh();
    await db.totals.put({ day: '2026-12-14', counts: { offers: 1 } });
    const stand = worker();

    await send(db, { fetch: stand.fetch });

    expect(stand.sent).toEqual([]);
  });

  it.each([
    ['can’t reach the Worker', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['is turned away for now', () => new Response('Too many reports.', { status: 429 })],
    ['finds the Worker failing', () => new Response('', { status: 503 })],
  ])('keeps the days for the next send when it %s', async (_, answer) => {
    const db = fresh();
    await db.totals.bulkPut(DAYS);
    const lines = logged();

    await send(db, { fetch: worker(answer).fetch });
    expect(await db.totals.count()).toBe(3);
    expect(await db.sentReports.count()).toBe(0);
    expect(lines.map(({ level }) => level)).toEqual(['warn']);

    const next = worker();
    await send(db, { fetch: next.fetch, now: () => NOW + 60 * 60 * 1000 });
    expect(next.reports()).toEqual([
      {
        ...ABOUT,
        counts: { 'fills started: Greenhouse': 5, offers: 1, 'setup reached: welcome': 1 },
      },
    ]);
  });

  it.each([400, 413, 415])(
    'drops the days the Worker refuses (%i), with its reason logged, as it would refuse them again',
    async (status) => {
      const db = fresh();
      await db.totals.bulkPut(DAYS);
      const lines = logged();

      await send(db, {
        fetch: worker(() => new Response('A report adds at most 1 to that.', { status })).fetch,
      });

      expect(await db.totals.toArray()).toEqual([DAYS[2]]);
      expect(await db.sentReports.count()).toBe(0);
      expect(lines).toEqual([
        {
          level: 'error',
          message: `Totals: the Worker refused the report (${String(status)})`,
          details: ['A report adds at most 1 to that.'],
        },
      ]);
    },
  );

  it('holds each count to the most the Worker takes from one report', async () => {
    const db = fresh();
    // Days kept while sends failed: setup's names counted on two browsers' days, and a busy week.
    await db.totals.bulkPut([
      { day: '2026-12-12', counts: { 'setup reached: welcome': 1, 'fills started: Lever': 700 } },
      { day: '2026-12-13', counts: { 'setup reached: welcome': 1, 'fills started: Lever': 700 } },
    ]);
    const stand = worker();

    await send(db, { fetch: stand.fetch });

    expect(stand.reports()).toEqual([
      {
        ...ABOUT,
        counts: {
          'setup reached: welcome': mostFor('setup reached: welcome'),
          'fills started: Lever': mostFor('fills started: Lever'),
        },
      },
    ]);
    expect([mostFor('setup reached: welcome'), mostFor('fills started: Lever')]).toEqual([1, 1000]);
  });

  it('keeps the reports sent in the last 30 days, and deletes older ones', async () => {
    const db = fresh();
    const report = { ...ABOUT, counts: { offers: 1 } };
    await db.sentReports.bulkPut([
      { sentAt: NOW - 31 * DAY, report },
      { sentAt: NOW - 30 * DAY, report },
      { sentAt: NOW - 29 * DAY, report },
    ]);
    await db.totals.bulkPut(DAYS);

    await send(db, { fetch: worker().fetch });

    expect((await db.sentReports.toArray()).map(({ sentAt }) => (NOW - sentAt) / DAY)).toEqual([
      30, 29, 0,
    ]);
  });

  it.each([
    ['the totals are off', { on: () => Promise.resolve(false) }],
    ['there’s nothing to send', {}],
  ])('deletes the reports sent over 30 days ago at each check, though %s', async (_, options) => {
    const db = fresh();
    const report = { ...ABOUT, counts: { offers: 1 } };
    await db.sentReports.bulkPut([
      { sentAt: NOW - 31 * DAY, report },
      { sentAt: NOW - 29 * DAY, report },
    ]);
    const stand = worker();

    await send(db, { fetch: stand.fetch, ...options });

    expect(stand.sent).toEqual([]);
    expect((await db.sentReports.toArray()).map(({ sentAt }) => (NOW - sentAt) / DAY)).toEqual([
      29,
    ]);
  });
});

describe('the reports kept', () => {
  it('are those sent in the last 30 days, any older deleted as they’re read', async () => {
    const db = fresh();
    const report = { ...ABOUT, counts: { offers: 1 } };
    const kept = [
      { sentAt: NOW - 30 * DAY, report },
      { sentAt: NOW - 2 * DAY, report },
    ];
    await db.sentReports.bulkPut([{ sentAt: NOW - 31 * DAY, report }, ...kept]);

    expect(await reportsKept(db, NOW)).toEqual(kept);
    expect(await db.sentReports.toArray()).toEqual(kept);
  });
});

describe('where the totals go', () => {
  it('is fillfree’s Worker from a release build, and nowhere from any other', () => {
    expect(totalsAddress('release')).toBe(LIVE_ADDRESS);
    expect(LIVE_ADDRESS).toBe('https://totals.fillfree.app/report');
    expect(totalsAddress('production', undefined)).toBeUndefined();
    expect(totalsAddress('development', '')).toBeUndefined();
  });

  it('is a stand-in given as another build is made, and never in place of the Worker', () => {
    const standIn = 'https://totals.example.test/report';
    expect(totalsAddress('production', standIn)).toBe(standIn);
    expect(totalsAddress('totals-off', standIn)).toBe(standIn);
    expect(totalsAddress('release', standIn)).toBe(LIVE_ADDRESS);
  });
});
