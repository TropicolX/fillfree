import { describe, expect, it, vi } from 'vitest';
import { allowanceBack, queueHold, RESUME_ALARM, resumeAlarm } from './queue-allowance';

/* The queue's hold while every free allowance is used up, with stand-ins for settings and alarms. */

const NOW = Date.UTC(2026, 11, 2, 15);

/** Settings holding these values, and what's set kept in them. */
function settingsWith(values: Record<string, unknown>) {
  return {
    get: vi.fn((key: string) => Promise.resolve(values[key])),
    set: vi.fn((key: string, value: unknown) => {
      values[key] = value;
      return Promise.resolve();
    }),
  } as never;
}

describe('the queue’s hold', () => {
  it('ends when the first used-up free allowance comes back, and is nothing where none is used up now', async () => {
    const utc = Date.UTC(2026, 11, 3);
    const pacific = Date.UTC(2026, 11, 3, 8);

    expect(
      await allowanceBack(
        settingsWith({ aiSpent: { google: pacific, free: utc, old: NOW - 1 } }),
        NOW,
      ),
    ).toBe(utc);
    expect(await allowanceBack(settingsWith({ aiSpent: { old: NOW - 1 } }), NOW)).toBeUndefined();
  });

  it('is kept in settings, so a background woken from sleep holds too', async () => {
    const values: Record<string, unknown> = { queueHeldUntil: 0 };
    const hold = queueHold(settingsWith(values));

    await hold.set(NOW + 60_000);

    expect(await hold.until()).toBe(NOW + 60_000);
    expect(values['queueHeldUntil']).toBe(NOW + 60_000);
  });

  it('sets an alarm for when it ends, which looks at the queue then, and at no other alarm', () => {
    const listeners: ((alarm: { name: string }) => void)[] = [];
    const created: [string, { when: number }][] = [];
    const tick = vi.fn(() => Promise.resolve());
    const resumeAt = resumeAlarm(
      {
        create: (name, info) => created.push([name, info]),
        onAlarm: { addListener: (listener) => listeners.push(listener) },
      },
      tick,
    );

    resumeAt(NOW + 60_000);
    for (const listener of listeners) listener({ name: 'fillfree-queue' });
    expect(tick).not.toHaveBeenCalled();
    for (const listener of listeners) listener({ name: RESUME_ALARM });

    expect(created).toEqual([[RESUME_ALARM, { when: NOW + 60_000 }]]);
    expect(tick).toHaveBeenCalledOnce();
  });
});
