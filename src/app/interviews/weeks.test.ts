import { afterEach, describe, expect, it } from 'vitest';
import { weeksOf } from './weeks';

/* The weeks beside the Interviews list, over made-up interviews. */

/** Saturday 12 December 2026, at 2 PM. */
const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const at = (month: number, day: number, hour = 10) => new Date(2026, month, day, hour).getTime();
const MONDAY = 1;
const SUNDAY = 7;

const zone = process.env['TZ'];

afterEach(() => {
  if (zone === undefined) delete process.env['TZ'];
  else process.env['TZ'] = zone;
});

const day = (date: Date | undefined) =>
  date === undefined ? undefined : [date.getFullYear(), date.getMonth() + 1, date.getDate()];

describe('the weeks beside the interviews', () => {
  it('start with this one, on the week’s first day, and are two where the last is within them', () => {
    const coming = [{ at: at(11, 16), mark: 'coming' }] as const;
    const fromMonday = weeksOf(coming, NOW, MONDAY);
    expect(day(fromMonday?.first)).toEqual([2026, 12, 7]);
    expect(day(fromMonday?.last)).toEqual([2026, 12, 20]);
    expect(fromMonday?.days).toHaveLength(14);
    // Two still where the last one is tomorrow, in this one.
    expect(weeksOf([{ at: at(11, 13), mark: 'coming' }], NOW, MONDAY)?.days).toHaveLength(14);
    const fromSunday = weeksOf(coming, NOW, SUNDAY);
    expect(day(fromSunday?.first)).toEqual([2026, 12, 6]);
    expect(day(fromSunday?.last)).toEqual([2026, 12, 19]);

    // Today is marked, and the days before it are over.
    const days = fromMonday?.days ?? [];
    expect(days.filter(({ today }) => today).map(({ date }) => day(date))).toEqual([
      [2026, 12, 12],
    ]);
    expect(days.filter(({ over }) => over).map(({ date }) => date.getDate())).toEqual([
      7, 8, 9, 10, 11,
    ]);
  });

  it('go on to the week of the last one coming up, six at most, across a year and a change of the clocks', () => {
    // Monday 4 January is the fifth week from Monday 7 December.
    const january = weeksOf([{ at: at(12, 4), mark: 'coming' }], NOW, MONDAY);
    expect(day(january?.last)).toEqual([2027, 1, 10]);
    expect(january?.days).toHaveLength(35);
    expect(january?.days.find(({ mark }) => mark === 'coming')?.date).toEqual(new Date(2027, 0, 4));
    // The day before it is still the fourth.
    expect(weeksOf([{ at: at(12, 3, 23), mark: 'needs' }], NOW, MONDAY)?.days).toHaveLength(28);

    const far = weeksOf(
      [
        { at: at(11, 14), mark: 'coming' },
        { at: at(16, 4), mark: 'needs' },
      ],
      NOW,
      MONDAY,
    );
    expect(far?.days).toHaveLength(42);

    // Every day is there once, though the clocks go forward among them.
    process.env['TZ'] = 'Europe/Stockholm';
    const march = new Date(2026, 2, 20, 9).getTime();
    const dates = weeksOf([{ at: at(3, 6), mark: 'coming' }], march, MONDAY)?.days ?? [];
    expect(dates).toHaveLength(28);
    expect(new Set(dates.map(({ date }) => date.toDateString())).size).toBe(28);
    expect(dates.at(21)?.mark).toBe('coming');
  });

  it('mark each day by what’s on it, what needs them over what’s to come over what’s done, and say which marks they have', () => {
    const weeks = weeksOf(
      [
        // Done before this week: not in them, and never carrying them on.
        { at: at(10, 4), mark: 'done' },
        { at: at(11, 8), mark: 'done' },
        { at: at(11, 16), mark: 'coming' },
        { at: at(11, 16, 15), mark: 'done' },
        { at: at(11, 18), mark: 'coming' },
        { at: at(11, 18, 16), mark: 'needs' },
      ],
      NOW,
      MONDAY,
    );
    expect(
      weeks?.days.flatMap(({ date, mark }) => (mark === undefined ? [] : [[date.getDate(), mark]])),
    ).toEqual([
      [8, 'done'],
      [16, 'coming'],
      [18, 'needs'],
    ]);
    expect([...(weeks?.marks ?? [])].sort()).toEqual(['coming', 'done', 'needs']);
    expect([...(weeksOf([{ at: at(11, 16), mark: 'coming' }], NOW, MONDAY)?.marks ?? [])]).toEqual([
      'coming',
    ]);
  });

  it('aren’t there with nothing on any of their days', () => {
    expect(weeksOf([], NOW, MONDAY)).toBeUndefined();
    expect(weeksOf([{ at: at(10, 20), mark: 'done' }], NOW, MONDAY)).toBeUndefined();
  });
});
