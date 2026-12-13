import { describe, expect, it } from 'vitest';
import { FEED_ALARM, startFeed } from './feed';
import type { Alarms } from './repeating';

/* The feed's alarm in the background, over a stand-in for the browser's alarms. */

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
