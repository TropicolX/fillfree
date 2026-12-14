import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type LogLevel, setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { AI_ERRORS } from '../errors/ai';
import { ERRORS, NAMED_ERRORS } from '../errors/errors';
import { SITE_NAMES } from '../report/report';
import { errorShown } from './shown';
import { type Counted, DayTotals, Totals } from './totals';

/* The day's totals, counted over a database of their own. */

const opened: AppDb[] = [];
afterEach(async () => {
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

// Late on a day and early the next, in the device's own time.
const LATE = new Date(2026, 11, 13, 23, 30).getTime();
const EARLY = new Date(2026, 11, 14, 0, 30).getTime();

describe('the day’s totals', () => {
  it('keeps each count under its day in the device’s own time, adding to what’s there', async () => {
    const db = fresh();
    let now = LATE;
    const totals = new Totals(db, { now: () => now });

    await totals.count('offers');
    await totals.count('offers');
    await totals.count('interviews', 3);
    now = EARLY;
    await totals.count('offers');

    expect(await db.totals.toArray()).toEqual([
      { day: '2026-12-13', counts: { offers: 2, interviews: 3 } },
      { day: '2026-12-14', counts: { offers: 1 } },
    ]);
  });

  it('counts nothing while they’re off, and nothing for none', async () => {
    const db = fresh();
    const totals = new Totals(db, { now: () => LATE });
    const logged: string[] = [];
    const restore = setLogSink((_level, message) => logged.push(message));
    try {
      await totals.count('interviews', 0);
    } finally {
      restore();
    }
    expect(await db.totals.count()).toBe(0);
    expect(logged).toEqual([]);

    await new SettingsRepository(db).set('totalsOn', false);
    await totals.count('applications sent');
    expect(await db.totals.count()).toBe(0);
  });

  it('turned off, drop the days not sent and keep the reports sent; on again, count from then', async () => {
    const db = fresh();
    const totals = new Totals(db, { now: () => LATE });
    const sent = {
      sentAt: LATE - 60_000,
      report: { version: '0.1.0', browser: 'chrome', os: 'mac', counts: { offers: 1 } },
    };
    await db.sentReports.put(sent);
    await db.totals.put({ day: '2026-12-12', counts: { interviews: 2 } });
    await totals.count('offers');

    await totals.turn(false);
    expect(await new SettingsRepository(db).get('totalsOn')).toBe(false);
    expect(await db.totals.count()).toBe(0);
    expect(await db.sentReports.toArray()).toEqual([sent]);

    await totals.turn(true);
    expect(await db.totals.count()).toBe(0);
    await totals.count('offers');
    expect(await db.totals.toArray()).toEqual([{ day: '2026-12-13', counts: { offers: 1 } }]);
  });

  it('count from install in Chrome’s and Edge’s builds, by fillfree’s setting', async () => {
    const db = fresh();
    const refused = vi.fn(() => Promise.resolve(false));
    for (const build of ['chrome', 'edge']) {
      await new Totals(db, { now: () => LATE, build, allowed: refused }).count('offers');
    }
    expect(await db.totals.get('2026-12-13')).toEqual({ day: '2026-12-13', counts: { offers: 2 } });
    expect(refused).not.toHaveBeenCalled();
  });

  it('count in Firefox’s build only while Firefox allows them, whatever the setting says', async () => {
    const db = fresh();
    let allowed = false;
    const totals = new Totals(db, {
      now: () => LATE,
      build: 'firefox',
      allowed: () => Promise.resolve(allowed),
    });

    await totals.count('offers');
    await totals.countOnce('setup reached: resume');
    expect(await db.totals.count()).toBe(0);

    allowed = true;
    await new SettingsRepository(db).set('totalsOn', false);
    await totals.count('offers');
    await totals.countOnce('setup reached: resume');
    expect(await db.totals.toArray()).toEqual([
      { day: '2026-12-13', counts: { offers: 1, 'setup reached: resume': 1 } },
    ]);
  });

  it('as Firefox’s permission goes, drop the days not sent and keep the reports sent', async () => {
    const db = fresh();
    const sent = {
      sentAt: LATE - 60_000,
      report: { version: '0.1.0', browser: 'firefox', os: 'linux', counts: { offers: 1 } },
    };
    await db.sentReports.put(sent);
    await db.totals.bulkPut([
      { day: '2026-12-12', counts: { interviews: 2 } },
      { day: '2026-12-13', counts: { offers: 1 } },
    ]);

    await new Totals(db, {
      build: 'firefox',
      allowed: () => Promise.resolve(false),
    }).forgetUnsent();

    expect(await db.totals.count()).toBe(0);
    expect(await db.sentReports.toArray()).toEqual([sent]);
  });

  it('count a name once on this browser, however often and on whatever day it happens', async () => {
    const db = fresh();
    let now = LATE;
    const totals = new Totals(db, { now: () => now });
    const logged: string[] = [];
    const restore = setLogSink((_level, message) => logged.push(message));
    try {
      await totals.countOnce('setup reached: resume');
      await totals.countOnce('setup reached: resume');
      now = EARLY;
      await totals.countOnce('setup reached: resume');
      await totals.countOnce('AI connected: gemini');
    } finally {
      restore();
    }

    expect(logged).toEqual([]);

    expect(await db.totals.toArray()).toEqual([
      { day: '2026-12-13', counts: { 'setup reached: resume': 1 } },
      { day: '2026-12-14', counts: { 'AI connected: gemini': 1 } },
    ]);
  });

  it('count nothing once while they’re off, and count it the first time it happens on', async () => {
    const db = fresh();
    const totals = new Totals(db, { now: () => LATE });
    const settings = new SettingsRepository(db);

    await settings.set('totalsOn', false);
    await totals.countOnce('resume skipped');
    expect(await db.totals.count()).toBe(0);

    await settings.set('totalsOn', true);
    await totals.countOnce('resume skipped');
    expect(await db.totals.get('2026-12-13')).toEqual({
      day: '2026-12-13',
      counts: { 'resume skipped': 1 },
    });
  });

  it('count a name once only where its count is kept, and count it the next time where it isn’t', async () => {
    const db = fresh();
    const totals = new Totals(db, { now: () => LATE });
    const logged: string[] = [];
    const restore = setLogSink((_level, message) => logged.push(message));
    try {
      vi.spyOn(db.totals, 'put').mockRejectedValueOnce(new Error('The disk is full'));
      await totals.countOnce('resume read');
    } finally {
      restore();
      vi.restoreAllMocks();
    }
    expect(logged).toEqual(['Totals: a count couldn’t be kept']);
    expect(await db.countedOnce.count()).toBe(0);

    await totals.countOnce('resume read');
    expect(await db.totals.get('2026-12-13')).toEqual({
      day: '2026-12-13',
      counts: { 'resume read': 1 },
    });
  });

  it('take every error in the table by its code, alone and on each site, and no code that isn’t', () => {
    const codes = [
      ...Object.values(ERRORS),
      ...Object.values(NAMED_ERRORS),
      ...Object.values(AI_ERRORS),
    ].map(({ code }) => code);
    const names = codes.flatMap((code) => [
      errorShown(code),
      ...SITE_NAMES.map((site) => errorShown(code, site)),
    ]);
    const counts = Object.fromEntries(names.map((name) => [name, 1]));

    expect(DayTotals.parse({ day: '2026-12-13', counts }).counts).toEqual(counts);
    expect(DayTotals.safeParse({ day: '2026-12-13', counts: { 'error E999': 1 } }).success).toBe(
      false,
    );
  });

  it('keeps nothing but what’s on its list, logging what it refused', async () => {
    const db = fresh();
    const logged: { level: LogLevel; message: string }[] = [];
    const restore = setLogSink((level, message) => logged.push({ level, message }));
    try {
      await new Totals(db, { now: () => LATE }).count('Harbour Ferries' as Counted);
    } finally {
      restore();
    }

    expect(await db.totals.count()).toBe(0);
    expect(logged).toEqual([{ level: 'error', message: 'Totals: a count couldn’t be kept' }]);
  });

  it('made in a wider change, counts once it’s kept, and not where it isn’t', async () => {
    const db = fresh();
    const totals = new Totals(db, { now: () => LATE });

    await db.transaction('rw', db.records, async () => {
      await totals.count('offers');
    });
    await vi.waitFor(async () => {
      expect(await db.totals.get('2026-12-13')).toEqual({
        day: '2026-12-13',
        counts: { offers: 1 },
      });
    });

    await expect(
      db.transaction('rw', db.records, async () => {
        await totals.count('offers');
        throw new Error('Taken back');
      }),
    ).rejects.toThrow('Taken back');
    await totals.count('interviews');
    expect(await db.totals.get('2026-12-13')).toEqual({
      day: '2026-12-13',
      counts: { offers: 1, interviews: 1 },
    });
  });
});
