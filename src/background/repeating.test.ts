import { describe, expect, it } from 'vitest';
import { CALENDARS_ALARM, startCalendarReads } from './calendar-reads';
import { FEED_ALARM, startFeed } from './feed';
import type { Alarms } from './repeating';
import { startTotalsSend, TOTALS_ALARM } from './totals-send';

/*
 * The feed's, the calendars' and the totals' alarms in the background, over a stand-in for the
 * browser's.
 */

/** Alarms as the browser keeps them, with a way to ring one. */
function alarms(existing: string[] = []) {
  const set = new Map(existing.map((name) => [name, {}]));
  const created: { name: string; info: unknown }[] = [];
  const listeners: ((alarm: { name: string }) => void)[] = [];
  const api: Alarms = {
    get: (name) => Promise.resolve(set.get(name)),
    create: (name, info) => {
      set.set(name, info);
      created.push({ name, info });
    },
    onAlarm: { addListener: (listener) => listeners.push(listener) },
  };
  const ring = (name: string) => {
    for (const listener of listeners) listener({ name });
  };
  return { api, created, ring };
}

describe('the feed’s alarm', () => {
  it('is set once, every 20 minutes from a minute after it starts', async () => {
    const fresh = alarms();
    await startFeed(fresh.api, () => Promise.resolve());
    const kept = alarms([FEED_ALARM]);
    await startFeed(kept.api, () => Promise.resolve());

    expect(fresh.created).toEqual([
      { name: FEED_ALARM, info: { delayInMinutes: 1, periodInMinutes: 20 } },
    ]);
    // Set again, it would put its next ring back.
    expect(kept.created).toEqual([]);
  });

  it('refreshes at each ring, one at a time, and at no other alarm’s', async () => {
    const { api, ring } = alarms([FEED_ALARM]);
    const held = Promise.withResolvers<undefined>();
    let runs = 0;
    await startFeed(api, () => {
      runs += 1;
      return held.promise;
    });

    ring(FEED_ALARM);
    ring(FEED_ALARM);
    ring('another');
    expect(runs).toBe(1);
    held.resolve(undefined);
    await held.promise;
    await Promise.resolve();
    ring(FEED_ALARM);

    expect(runs).toBe(2);
  });
});

describe('the calendars’ alarm', () => {
  it('is set once, every hour from a minute after it starts, and reads them at its own ring', async () => {
    const fresh = alarms();
    let reads = 0;
    await startCalendarReads(fresh.api, () => {
      reads += 1;
      return Promise.resolve();
    });
    const kept = alarms([CALENDARS_ALARM]);
    await startCalendarReads(kept.api, () => Promise.resolve());

    fresh.ring(FEED_ALARM);
    fresh.ring(CALENDARS_ALARM);

    expect(fresh.created).toEqual([
      { name: CALENDARS_ALARM, info: { delayInMinutes: 1, periodInMinutes: 60 } },
    ]);
    expect(kept.created).toEqual([]);
    expect(reads).toBe(1);
  });
});

describe('the totals’ alarm', () => {
  it('is set once, every hour from a minute after it starts, and sends at its own ring', async () => {
    const fresh = alarms();
    let sends = 0;
    await startTotalsSend(fresh.api, () => {
      sends += 1;
      return Promise.resolve();
    });
    const kept = alarms([TOTALS_ALARM]);
    await startTotalsSend(kept.api, () => Promise.resolve());

    fresh.ring(CALENDARS_ALARM);
    fresh.ring(TOTALS_ALARM);

    expect(fresh.created).toEqual([
      { name: TOTALS_ALARM, info: { delayInMinutes: 1, periodInMinutes: 60 } },
    ]);
    expect(kept.created).toEqual([]);
    expect(sends).toBe(1);
  });
});
