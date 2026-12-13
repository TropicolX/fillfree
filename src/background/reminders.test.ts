import { afterEach, describe, expect, it } from 'vitest';
import type { Reminder } from '../app/applications/reminders';
import { setLogSink, type LogLevel } from '../lib/logger';
import {
  REMINDER_ALARM,
  reminderId,
  reminderOpens,
  startReminders,
  type ReminderAlarms,
} from './reminders';

/*
 * The reminders of next steps due, over stand-ins for the browser's alarms, the settings, the
 * records and the notifications, at moments in the device's own time.
 */

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

const at = (date: number, hours: number, minutes = 0) =>
  new Date(2026, 11, date, hours, minutes).getTime();

const record = (id: string, title: string, steps: Record<string, unknown>[]) => ({
  id,
  createdAt: 1,
  updatedAt: 1,
  address: `https://jobs.lever.co/northwind/${id}/apply`,
  title,
  stage: 'applied',
  moves: [],
  by: 'panel',
  documents: [],
  answers: [],
  notes: '',
  steps,
  contacts: [],
});

const step = (id: string, words: string, due: string, over: Record<string, unknown> = {}) => ({
  id,
  words,
  at: 1,
  due,
  ...over,
});

const RECORDS = [
  record('r1', 'Harbour Pilot', [
    step('s1', 'Call the recruiter back', '2026-12-16'),
    step('s2', 'Write to the captain', '2026-12-15'),
    step('s3', 'Ask about the rota', '2026-12-16', { doneAt: 5 }),
  ]),
  record('r2', 'Deck Officer', [
    step('s4', 'Post the signed form', '2026-12-16'),
    step('s5', 'Book the medical', '2026-12-17'),
  ]),
];

/**
 * The reminders started at `now`, over records and settings kept in memory, each part failing
 * where it's told to. `rung` rings the alarm and settles once the next one is set.
 */
function started(
  first: { now: number; records?: unknown[]; on?: boolean },
  failing: { read?: number; keep?: boolean; show?: boolean } = {},
) {
  let now = first.now;
  let rows = first.records ?? RECORDS;
  let reads = 0;
  const kept: Record<string, unknown> = { remindersOn: first.on ?? true, remindedOn: '' };
  const told: Reminder[] = [];
  const set: number[] = [];
  const listeners: ((alarm: { name: string }) => void)[] = [];
  let settled: (() => void) | undefined;
  const alarms: ReminderAlarms = {
    create: (name, { when }) => {
      expect(name).toBe(REMINDER_ALARM);
      set.push(when);
      settled?.();
    },
    onAlarm: { addListener: (listener) => listeners.push(listener) },
  };
  const next = () =>
    new Promise<void>((resolve) => {
      settled = resolve;
    });
  const firstSet = next();
  startReminders(alarms, {
    settings: {
      get: (key) => Promise.resolve(kept[key]) as never,
      set: (key, value) => {
        if (failing.keep === true) return Promise.reject(new Error('DatabaseClosedError: closed'));
        kept[key] = value;
        return Promise.resolve();
      },
    },
    records: {
      list: () => {
        reads += 1;
        if (reads <= (failing.read ?? 0)) {
          return Promise.reject(new Error('DatabaseClosedError: the database is closed'));
        }
        return Promise.resolve(rows) as never;
      },
    },
    jobs: { get: () => Promise.resolve(undefined) },
    notify: (reminder) => {
      if (failing.show === true) return Promise.reject(new Error('notifications are blocked'));
      told.push(reminder);
      return Promise.resolve();
    },
    now: () => now,
  });
  return {
    told,
    set,
    kept,
    started: firstSet,
    /** Rings the alarm at `when`, as many times at once as `times` says. */
    rung: async (when: number, times = 1) => {
      now = when;
      let left = times;
      const done = new Promise<void>((resolve) => {
        settled = () => {
          left -= 1;
          if (left === 0) resolve();
        };
      });
      for (let ring = 0; ring < times; ring += 1) {
        for (const listener of listeners) listener({ name: REMINDER_ALARM });
      }
      await done;
    },
    change: (records: unknown[]) => {
      rows = records;
    },
    /** Another alarm of fillfree's, rung. */
    other: () => {
      for (const listener of listeners) listener({ name: 'feed-refresh' });
    },
  };
}

describe('the reminders of next steps due', () => {
  it('sends the day’s at 9:00, of the steps due that day, once, then sets the next', async () => {
    const shown = started({ now: at(16, 8, 30) });
    await shown.started;
    expect(shown.told).toEqual([]);
    expect(shown.set).toEqual([at(16, 9)]);

    await shown.rung(at(16, 9));

    expect(shown.told).toEqual([
      {
        title: '2 next steps due today',
        message: 'Call the recruiter back and Post the signed form',
        opens: 'next-steps',
      },
    ]);
    expect(shown.kept['remindedOn']).toBe('2026-12-16');
    expect(shown.set.at(-1)).toBe(at(17, 9));
    // Woken again that day, with a step given today's day since: nothing more.
    shown.change([
      ...RECORDS,
      record('r3', 'Fleet Planner', [step('s6', 'Send it', '2026-12-16')]),
    ]);
    await shown.rung(at(16, 15));
    expect(shown.told).toHaveLength(1);
    // The next day's, of its own.
    await shown.rung(at(17, 9));
    expect(shown.told.at(-1)).toEqual({
      title: 'Due today: Book the medical',
      message: 'Deck Officer',
      opens: { application: 'r2' },
    });
  });

  it('sends the day’s as fillfree first wakes after 9:00, the browser closed at 9:00', async () => {
    const shown = started({ now: at(16, 10, 30) });
    await shown.started;

    expect(shown.told.map(({ title }) => title)).toEqual(['2 next steps due today']);
    expect(shown.set).toEqual([at(17, 9)]);
  });

  it('sends none on a day with none due, or for steps overdue', async () => {
    const shown = started({ now: at(18, 9) });
    await shown.started;

    expect(shown.told).toEqual([]);
    expect(shown.kept['remindedOn']).toBe('2026-12-18');
  });

  it('sends none turned off, nor that day once turned on again', async () => {
    const shown = started({ now: at(16, 9, 30), on: false });
    await shown.started;
    expect(shown.told).toEqual([]);

    shown.kept['remindersOn'] = true;
    await shown.rung(at(16, 11));
    expect(shown.told).toEqual([]);
    await shown.rung(at(17, 9));
    expect(shown.told.map(({ title }) => title)).toEqual(['Due today: Book the medical']);
  });

  it('sends one where two wakes come at once', async () => {
    const shown = started({ now: at(16, 8) });
    await shown.started;

    await shown.rung(at(16, 9), 2);

    expect(shown.told).toHaveLength(1);
  });

  it('heeds only its own alarm', async () => {
    const shown = started({ now: at(16, 8) });
    await shown.started;

    shown.other();
    // Every stand-in answers at once: a task later, any check it began has set the alarm.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(shown.set).toEqual([at(16, 9)]);
  });

  it('logs a day it couldn’t read, with its cause, and tries again at the next wake', async () => {
    const logged: { level: LogLevel; message: string; details: unknown[] }[] = [];
    restore = setLogSink((level, message, details) => logged.push({ level, message, details }));
    const shown = started({ now: at(16, 9) }, { read: 1 });
    await shown.started;

    expect(shown.told).toEqual([]);
    expect(shown.kept['remindedOn']).toBe('');
    expect(logged.map(({ message }) => message)).toEqual([
      'Reminders: the next steps due today couldn’t be read',
    ]);
    expect(JSON.stringify(logged[0]?.details)).toMatch(/DatabaseClosed/);
    await shown.rung(at(16, 12));
    expect(shown.told).toHaveLength(1);
  });

  it('sends none where the day can’t be kept as reminded, and logs one not shown', async () => {
    const logged: { level: LogLevel; message: string; details: unknown[] }[] = [];
    restore = setLogSink((level, message, details) => logged.push({ level, message, details }));
    const unkept = started({ now: at(16, 9) }, { keep: true });
    await unkept.started;
    const unshown = started({ now: at(16, 9) }, { show: true });
    await unshown.started;

    expect(unkept.told).toEqual([]);
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['warn', 'Reminders: the day’s reminder wasn’t kept as sent, so it wasn’t sent'],
      ['warn', 'Reminders: the day’s notification wasn’t shown'],
    ]);
    expect(JSON.stringify(logged[0]?.details)).toMatch(/DatabaseClosed/);
    expect(JSON.stringify(logged[1]?.details)).toMatch(/blocked/);
    // Kept as reminded all the same, so it isn't tried again that day.
    expect(unshown.kept['remindedOn']).toBe('2026-12-16');
  });

  it('opens the one step’s application, or the list of them, pressed', () => {
    expect(reminderOpens(reminderId({ application: 'r1' }))).toBe('#/applications/r1');
    expect(reminderOpens(reminderId('next-steps'))).toBe('?focus=next-steps#/applications');
    // Another of fillfree's notifications isn't a reminder's.
    expect(reminderOpens('fillfree-queue-5d2e8f40')).toBeUndefined();
  });
});
