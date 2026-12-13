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
/** A press, with what the form held then. */
const PRESS = {
  address: FORM,
  title: 'Harbour Pilot',
  documents: [{ kind: 'resume' as const, name: 'alex-rivera.pdf' }],
  answers: [{ question: 'Email', answer: 'alex.rivera@example.com' }],
};
const THANKS = FORM.replace(/apply$/, 'thanks');
const inTab = (id: number): Sender => ({ tab: { id, url: FORM }, url: FORM });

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

/**
 * The records, keeping each send by hand they're given as record `r1`, which was as `was` says,
 * failing where they're told to.
 */
function records({
  failing = false,
  was = 'none',
}: { failing?: boolean; was?: 'none' | 'unsent' | 'sent' } = {}) {
  const sent: unknown[] = [];
  return {
    sent,
    sentByHand: (at: unknown) => {
      if (failing) return Promise.reject(new Error('DatabaseClosedError: the database is closed'));
      sent.push(at);
      return Promise.resolve({ record: { id: 'r1' } as never, was });
    },
  };
}

/** What the side panel says of each send, by tab, failing where it's told to. */
function panel({ failing = false } = {}) {
  const said = new Map<number, unknown>();
  return {
    said,
    set: (tabId: number, address: string, sent: unknown) => {
      if (failing) return Promise.reject(new Error('QuotaExceededError: session storage is full'));
      said.set(tabId, { address, ...(sent as object) });
      return Promise.resolve();
    },
    forget: (tabId: number) => {
      if (failing) return Promise.reject(new Error('QuotaExceededError: session storage is full'));
      said.delete(tabId);
      return Promise.resolve();
    },
  };
}

describe('the person’s own sends', () => {
  it('keeps a press for its tab, and watches its pages for what’s left of the wait', async () => {
    let now = 1_000;
    const { area } = storage();
    const answer = handSends({ area, records: records(), sents: panel(), now: () => now });

    await answer.pressedSend(PRESS, inTab(7));
    now += 10_000;

    expect(await answer.watchFor({}, inTab(7))).toEqual({ for: HAND_WAIT - 10_000 });
    // Another tab had no press; nor has this one once the wait is up.
    expect(await answer.watchFor({}, inTab(8))).toEqual({ for: 0 });
    now += HAND_WAIT;
    expect(await answer.watchFor({}, inTab(7))).toEqual({ for: 0 });
    expect(await answer.watchFor({}, {})).toEqual({ for: 0 });
  });

  it('keeps the application as sent by them, with what its form held, once a page says it went', async () => {
    let now = 1_000;
    const { area, kept } = storage();
    const sends = records();
    const said = panel();
    const answer = handSends({ area, records: sends, sents: said, now: () => now });
    await answer.pressedSend(PRESS, inTab(7));
    now += 2_000;

    await answer.sawSent({}, { tab: { id: 7, url: THANKS }, url: THANKS });
    await answer.sawSent({}, inTab(7));

    // With what the form held at the press.
    expect(sends.sent).toEqual([PRESS]);
    expect(kept.size).toBe(0);
    // And the panel beside the tab says so while it shows the page that said it went.
    expect([...said.said]).toEqual([[7, { address: THANKS, id: 'r1', was: 'none' }]]);
  });

  it('has the panel say nothing of one sent before, or where the browser gives no address', async () => {
    const sentBefore = panel();
    const before = handSends({
      area: storage().area,
      records: records({ was: 'sent' }),
      sents: sentBefore,
    });
    await before.pressedSend(PRESS, inTab(7));
    await before.sawSent({}, inTab(7));
    const unseen = panel();
    const noAddress = handSends({
      area: storage().area,
      records: records({ was: 'unsent' }),
      sents: unseen,
    });
    await noAddress.pressedSend(PRESS, inTab(7));
    await noAddress.sawSent({}, { tab: { id: 7 }, url: THANKS });

    expect(sentBefore.said.size).toBe(0);
    expect(unseen.said.size).toBe(0);
    // Kept with what was there before, all the same.
    const kept = panel();
    const unsent = handSends({
      area: storage().area,
      records: records({ was: 'unsent' }),
      sents: kept,
    });
    await unsent.pressedSend(PRESS, inTab(7));
    await unsent.sawSent({}, inTab(7));
    expect(kept.said.get(7)).toEqual({ address: FORM, id: 'r1', was: 'unsent' });
  });

  it('clears the panel’s line at the next press, so a send kept before shows none', async () => {
    let was: 'none' | 'sent' = 'none';
    const said = panel();
    const answer = handSends({
      area: storage().area,
      records: {
        sentByHand: () =>
          Promise.resolve({ record: { id: was === 'none' ? 'r1' : 'r2' } as never, was }),
      },
      sents: said,
    });
    const thanked = { tab: { id: 7, url: THANKS }, url: THANKS };
    await answer.pressedSend(PRESS, inTab(7));
    await answer.sawSent({}, thanked);
    expect(said.said.get(7)).toEqual({ address: THANKS, id: 'r1', was: 'none' });

    // Another job on the same board, sent before, thanked at the same address.
    was = 'sent';
    await answer.pressedSend({ ...PRESS, title: 'Deck Officer' }, inTab(7));
    expect(said.said.size).toBe(0);
    await answer.sawSent({}, thanked);
    expect(said.said.size).toBe(0);
  });

  it('keeps nothing where no press came before, or the wait is up, or there’s no tab', async () => {
    let now = 1_000;
    const { area } = storage();
    const kept = records();
    const said = panel();
    const answer = handSends({ area, records: kept, sents: said, now: () => now });

    await answer.sawSent({}, inTab(7));
    await answer.pressedSend(PRESS, {});
    await answer.sawSent({}, {});
    await answer.pressedSend(PRESS, inTab(7));
    now += HAND_WAIT;
    await answer.sawSent({}, inTab(7));

    expect(kept.sent).toEqual([]);
    expect(said.said.size).toBe(0);
  });

  it('logs a press, a send or the panel’s line not kept or cleared, with its cause', async () => {
    const logged: { level: LogLevel; message: string; details: unknown[] }[] = [];
    restore = setLogSink((level, message, details) => logged.push({ level, message, details }));
    const failingArea = handSends({
      area: storage({ failing: true }).area,
      records: records(),
      sents: panel(),
    });
    await failingArea.pressedSend(PRESS, inTab(7));
    const failingRecords = handSends({
      area: storage().area,
      records: records({ failing: true }),
      sents: panel(),
    });
    await failingRecords.pressedSend(PRESS, inTab(7));
    await failingRecords.sawSent({}, inTab(7));
    const sends = records();
    const failingPanel = handSends({
      area: storage().area,
      records: sends,
      sents: panel({ failing: true }),
    });
    await failingPanel.pressedSend(PRESS, inTab(7));
    await failingPanel.sawSent({}, inTab(7));

    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['warn', 'Sent by hand: the press wasn’t kept for its tab'],
      ['warn', 'Sent by hand: the application wasn’t kept as sent'],
      ['warn', 'Sent by hand: the side panel’s last line wasn’t cleared for its tab'],
      ['warn', 'Sent by hand: the side panel’s line wasn’t kept for its tab'],
    ]);
    // Each with its cause, as the browser gave it.
    expect(JSON.stringify(logged[0]?.details)).toMatch(/QuotaExceeded/);
    expect(JSON.stringify(logged[1]?.details)).toMatch(/DatabaseClosed/);
    expect(JSON.stringify(logged[2]?.details)).toMatch(/QuotaExceeded/);
    expect(JSON.stringify(logged[3]?.details)).toMatch(/QuotaExceeded/);
    // The application is kept all the same.
    expect(sends.sent).toEqual([PRESS]);
  });
});
