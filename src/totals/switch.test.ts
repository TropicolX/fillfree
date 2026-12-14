import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import type { DataCollection, FirefoxPermissions } from './on';
import type { SentReport } from './send';
import { forgetAsFirefoxRemoves, totalsSwitch } from './switch';
import { Totals } from './totals';

/* Settings' switch for the totals, over a database of its own and a stand-in for Firefox. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const SENT: SentReport = {
  sentAt: new Date(2026, 11, 13, 10).getTime(),
  report: { version: '0.1.0', browser: 'firefox', os: 'linux', counts: { offers: 1 } },
};

/** A database with a day counted and not sent, and a report sent. */
async function counted() {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  await db.totals.put({ day: '2026-12-13', counts: { interviews: 2 } });
  await db.sentReports.put(SENT);
  return db;
}

type Listener = (permissions: DataCollection) => void;

const TOTALS = { data_collection: ['technicalAndInteraction'] };
const A_SITE = { origins: ['https://boards.example.com/*'], data_collection: [] };

/**
 * Firefox's permissions, with the totals' allowed as `granted` says; asked, the person answers
 * `answer`. Each call is kept in `calls`, and each change is heard as Firefox tells of it.
 */
function firefox({ granted = false, answer = true } = {}) {
  const calls: string[] = [];
  const added = new Set<Listener>();
  const removed = new Set<Listener>();
  const event = (listeners: Set<Listener>) => ({
    addListener: (listener: Listener) => listeners.add(listener),
    removeListener: (listener: Listener) => listeners.delete(listener),
  });
  const permissions: FirefoxPermissions = {
    contains: () => Promise.resolve(granted),
    request: (asked) => {
      calls.push(`request ${JSON.stringify(asked)}`);
      if (answer) {
        granted = true;
        for (const listener of added) listener(asked);
      }
      return Promise.resolve(answer);
    },
    remove: (taken) => {
      calls.push(`remove ${JSON.stringify(taken)}`);
      granted = false;
      for (const listener of removed) listener(taken);
      return Promise.resolve(true);
    },
    onAdded: event(added),
    onRemoved: event(removed),
  };
  return {
    permissions,
    calls,
    added: (permission: DataCollection) => {
      for (const listener of added) listener(permission);
    },
    removed: (permission: DataCollection) => {
      for (const listener of removed) listener(permission);
    },
    listening: () => added.size + removed.size,
  };
}

describe('the totals’ switch in Chrome and Edge', () => {
  it.each(['chrome', 'edge'])(
    'in %s, is fillfree’s setting; off drops what wasn’t sent and keeps what was',
    async (build) => {
      const db = await counted();
      const stand = firefox({ granted: true });
      const toggle = totalsSwitch(db, { build, permissions: () => stand.permissions });

      expect(await toggle.read()).toBe(true);
      expect(await toggle.keep(false)).toBe(false);
      expect(await toggle.read()).toBe(false);
      expect(await db.totals.count()).toBe(0);
      expect(await db.sentReports.toArray()).toEqual([SENT]);

      expect(await toggle.keep(true)).toBe(true);
      expect(await new SettingsRepository(db).get('totalsOn')).toBe(true);
      expect(toggle.watch).toBeUndefined();
      expect(stand.calls).toEqual([]);
    },
  );
});

describe('the totals’ switch in Firefox', () => {
  it('reads Firefox’s permission, not fillfree’s setting', async () => {
    const db = await counted();
    const stand = firefox({ granted: false });
    const toggle = totalsSwitch(db, { build: 'firefox', permissions: () => stand.permissions });

    expect(await new SettingsRepository(db).get('totalsOn')).toBe(true);
    expect(await toggle.read()).toBe(false);
  });

  it('asks Firefox as it’s pressed, before anything’s awaited, and is on as the person says', async () => {
    for (const answer of [true, false]) {
      const db = await counted();
      const stand = firefox({ answer });
      const toggle = totalsSwitch(db, { build: 'firefox', permissions: () => stand.permissions });

      const kept = toggle.keep(true);
      expect(stand.calls).toEqual([`request ${JSON.stringify(TOTALS)}`]);
      expect(await kept).toBe(answer);
      expect(await toggle.read()).toBe(answer);
    }
  });

  it('turned off, removes Firefox’s permission, drops what wasn’t sent and keeps what was', async () => {
    const db = await counted();
    const stand = firefox({ granted: true });
    const toggle = totalsSwitch(db, { build: 'firefox', permissions: () => stand.permissions });

    expect(await toggle.keep(false)).toBe(false);

    expect(stand.calls).toEqual([`remove ${JSON.stringify(TOTALS)}`]);
    expect(await toggle.read()).toBe(false);
    expect(await db.totals.count()).toBe(0);
    expect(await db.sentReports.toArray()).toEqual([SENT]);
  });

  it('hears the totals’ permission given or taken away outside fillfree, and nothing else', async () => {
    const db = await counted();
    const stand = firefox();
    const toggle = totalsSwitch(db, { build: 'firefox', permissions: () => stand.permissions });
    const heard: boolean[] = [];

    const stop = toggle.watch?.((on) => heard.push(on));
    stand.added(A_SITE);
    stand.added(TOTALS);
    stand.removed(A_SITE);
    stand.removed(TOTALS);
    stop?.();
    stand.added(TOTALS);

    expect(heard).toEqual([true, false]);
    expect(stand.listening()).toBe(0);
  });
});

describe('Firefox’s permission taken away, heard in the background', () => {
  it('drops what wasn’t sent and keeps what was, for the totals’ permission only', async () => {
    const db = await counted();
    const stand = firefox({ granted: true });
    forgetAsFirefoxRemoves(new Totals(db), stand.permissions);

    stand.removed(A_SITE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await db.totals.count()).toBe(1);

    stand.removed(TOTALS);
    await expect.poll(() => db.totals.count()).toBe(0);
    expect(await db.sentReports.toArray()).toEqual([SENT]);
  });

  it('logs why when what wasn’t sent can’t be deleted', async () => {
    const db = await counted();
    const stand = firefox({ granted: true });
    const totals = new Totals(db);
    totals.forgetUnsent = () =>
      Promise.reject(new Error('DatabaseClosedError: the database is closed'));
    const logged: { level: string; message: string; details: unknown[] }[] = [];
    const restore = setLogSink((level, message, details) =>
      logged.push({ level, message, details }),
    );
    try {
      forgetAsFirefoxRemoves(totals, stand.permissions);
      stand.removed(TOTALS);
      await expect.poll(() => logged.length).toBe(1);
    } finally {
      restore();
    }
    expect(logged).toEqual([
      {
        level: 'error',
        message: 'Totals: what wasn’t sent couldn’t be deleted as Firefox’s permission went',
        details: [
          expect.objectContaining({ message: 'DatabaseClosedError: the database is closed' }),
        ],
      },
    ]);
  });
});
