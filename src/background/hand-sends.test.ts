import { afterEach, describe, expect, it } from 'vitest';
import { setLogSink, type LogLevel } from '../lib/logger';
import type { Sender } from '../messaging/protocol';
import { HAND_WAIT } from '../page/contract';
import { handSends, type HandSendStorage } from './hand-sends';

/* The person's own sends on the boards' pages, over stand-ins for session storage and records. */

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

const FORM = 'https://jobs.lever.co/northwind/5d2e8f40-aa13-4b6e-9c3f-0e7d1b2a4c58/apply';
const inTab = (id: number): Sender => ({ tab: { id }, url: FORM });

/** Session storage as a plain map, failing every write where it's told to. */
function storage({ failing = false } = {}) {
  const kept = new Map<string, unknown>();
  const area: HandSendStorage = {
    get: (key) => Promise.resolve(kept.has(key) ? { [key]: kept.get(key) } : {}),
    set: (items) => {
      if (failing) return Promise.reject(new Error('QuotaExceededError: session storage is full'));
      for (const [key, value] of Object.entries(items)) kept.set(key, value);
      return Promise.resolve();
    },
    remove: (key) => {
      kept.delete(key);
      return Promise.resolve();
    },
  };
  return { area, kept };
}

/** The records, keeping each send by hand they're given, failing where they're told to. */
function records({ failing = false } = {}) {
  const sent: { address: string; title: string }[] = [];
  return {
    sent,
    sentByHand: (at: { address: string; title: string }) => {
      if (failing) return Promise.reject(new Error('DatabaseClosedError: the database is closed'));
      sent.push(at);
      return Promise.resolve({ record: {} as never, was: 'none' as const });
    },
  };
}

describe('the person’s own sends', () => {
  it('keeps a press for its tab, and watches its pages for what’s left of the wait', async () => {
    let now = 1_000;
    const { area } = storage();
    const answer = handSends({ area, records: records(), now: () => now });

    await answer.pressedSend({ address: FORM, title: 'Harbour Pilot' }, inTab(7));
    now += 10_000;

    expect(await answer.watchFor({}, inTab(7))).toEqual({ for: HAND_WAIT - 10_000 });
    // Another tab had no press; nor has this one once the wait is up.
    expect(await answer.watchFor({}, inTab(8))).toEqual({ for: 0 });
    now += HAND_WAIT;
    expect(await answer.watchFor({}, inTab(7))).toEqual({ for: 0 });
    expect(await answer.watchFor({}, {})).toEqual({ for: 0 });
  });

  it('keeps the application as sent by them once a page in the tab says it went, once', async () => {
    let now = 1_000;
    const { area, kept } = storage();
    const sends = records();
    const answer = handSends({ area, records: sends, now: () => now });
    await answer.pressedSend({ address: FORM, title: 'Harbour Pilot' }, inTab(7));
    now += 2_000;

    await answer.sawSent({}, { tab: { id: 7 }, url: FORM.replace(/apply$/, 'thanks') });
    await answer.sawSent({}, inTab(7));

    expect(sends.sent).toEqual([{ address: FORM, title: 'Harbour Pilot' }]);
    expect(kept.size).toBe(0);
  });

  it('keeps nothing where no press came before, or the wait is up, or there’s no tab', async () => {
    let now = 1_000;
    const { area } = storage();
    const kept = records();
    const answer = handSends({ area, records: kept, now: () => now });

    await answer.sawSent({}, inTab(7));
    await answer.pressedSend({ address: FORM, title: 'Harbour Pilot' }, {});
    await answer.sawSent({}, {});
    await answer.pressedSend({ address: FORM, title: 'Harbour Pilot' }, inTab(7));
    now += HAND_WAIT;
    await answer.sawSent({}, inTab(7));

    expect(kept.sent).toEqual([]);
  });

  it('logs a press or a send that couldn’t be kept, with its cause', async () => {
    const logged: { level: LogLevel; message: string; details: unknown[] }[] = [];
    restore = setLogSink((level, message, details) => logged.push({ level, message, details }));
    const failingArea = handSends({ area: storage({ failing: true }).area, records: records() });
    await failingArea.pressedSend({ address: FORM, title: 'Harbour Pilot' }, inTab(7));
    const failingRecords = handSends({ area: storage().area, records: records({ failing: true }) });
    await failingRecords.pressedSend({ address: FORM, title: 'Harbour Pilot' }, inTab(7));
    await failingRecords.sawSent({}, inTab(7));

    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['warn', 'Sent by hand: the press wasn’t kept for its tab'],
      ['warn', 'Sent by hand: the application wasn’t kept as sent'],
    ]);
    // Each with its cause, as the browser gave it.
    expect(JSON.stringify(logged[0]?.details)).toMatch(/QuotaExceeded/);
    expect(JSON.stringify(logged[1]?.details)).toMatch(/DatabaseClosed/);
  });
});
