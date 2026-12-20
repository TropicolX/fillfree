import { describe, expect, it } from 'vitest';
import { monthsOf } from './months';

/* The months beside the Interviews list, over made-up interviews. */

const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const at = (month: number, day: number, hour = 10) => new Date(2026, month, day, hour).getTime();
const MONDAY = 1;
const SUNDAY = 7;

describe('the months beside the interviews', () => {
  it('shows this month alone, its days from the week’s first, with today marked', () => {
    const [december, ...rest] = monthsOf([], NOW, MONDAY);
    expect(rest).toEqual([]);
    expect(december?.first).toEqual(new Date(2026, 11, 1));
    expect(december?.days).toHaveLength(31);
    // 1 December 2026 is a Tuesday: one day before it from Monday, two from Sunday.
    expect(december?.lead).toBe(1);
    expect(monthsOf([], NOW, SUNDAY)[0]?.lead).toBe(2);
    expect(december?.days.filter(({ today }) => today).map(({ date }) => date.getDate())).toEqual([
      12,
    ]);
  });

  it('marks each day by what’s on it: what needs them, then what’s to come, then what’s done', () => {
    const [december] = monthsOf(
      [
        { at: at(11, 5), mark: 'done' },
        { at: at(11, 16), mark: 'coming' },
        { at: at(11, 16, 15), mark: 'done' },
        { at: at(11, 20), mark: 'coming' },
        { at: at(11, 20, 16), mark: 'needs' },
      ],
      NOW,
      MONDAY,
    );
    const marks = december?.days.flatMap(({ date, mark }) =>
      mark === undefined ? [] : [[date.getDate(), mark]],
    );
    expect(marks).toEqual([
      [5, 'done'],
      [16, 'coming'],
      [20, 'needs'],
    ]);
  });

  it('goes on to the month of the last one coming up, three months at most', () => {
    const january = monthsOf([{ at: at(12, 4), mark: 'coming' }], NOW, MONDAY);
    expect(january.map(({ first }) => first)).toEqual([
      new Date(2026, 11, 1),
      new Date(2027, 0, 1),
    ]);
    expect(january[1]?.days[3]?.mark).toBe('coming');

    const far = monthsOf([{ at: at(16, 4), mark: 'needs' }], NOW, MONDAY);
    expect(far.map(({ first }) => first.getMonth())).toEqual([11, 0, 1]);
    // One done before this month, or past ones, never carry it on.
    expect(monthsOf([{ at: at(10, 4), mark: 'done' }], NOW, MONDAY)).toHaveLength(1);
  });
});
