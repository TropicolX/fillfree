import { afterEach, describe, expect, it } from 'vitest';
import { firstDayOf, goalOf, sentInWeek, weekByDay, weekOf } from './weekly-goal';

/* The weekly goal's week, its count of applications sent, and the goal as typed. */

const at = (date: number, hours = 12, minutes = 0, month = 11, year = 2026) =>
  new Date(year, month, date, hours, minutes).getTime();

const sent = (when: number) => ({ day: { sent: true, at: when } });
const saved = (when: number) => ({ day: { sent: false, at: when } });

const MONDAY = 1;
const SUNDAY = 7;

const zone = process.env['TZ'];

afterEach(() => {
  if (zone === undefined) delete process.env['TZ'];
  else process.env['TZ'] = zone;
});

describe('the weekly goal', () => {
  it('starts the week on the locale’s own first day, else Monday', () => {
    expect(firstDayOf('en-GB')).toBe(MONDAY);
    expect(firstDayOf('en-US')).toBe(SUNDAY);
    expect(firstDayOf('ar-EG')).toBe(6);
    // A locale the browser can't read.
    expect(firstDayOf('not a locale')).toBe(MONDAY);
  });

  it('runs a week from the start of its first day to the next week’s', () => {
    // Wednesday 16 December 2026.
    expect(weekOf(at(16), MONDAY)).toEqual({ from: at(14, 0), to: at(21, 0) });
    expect(weekOf(at(16), SUNDAY)).toEqual({ from: at(13, 0), to: at(20, 0) });
    // On its first day, and in the last minute of its last.
    expect(weekOf(at(14, 0), MONDAY)).toEqual({ from: at(14, 0), to: at(21, 0) });
    expect(weekOf(at(20, 23, 59), MONDAY)).toEqual({ from: at(14, 0), to: at(21, 0) });
    // Across a year's end: Friday 1 January 2027 is in the week from Monday 28 December.
    expect(weekOf(at(1, 12, 0, 0, 2027), MONDAY)).toEqual({
      from: at(28, 0),
      to: at(4, 0, 0, 0, 2027),
    });
  });

  it('keeps a week with a clock change to its seven days', () => {
    // Clocks go forward in London early on Sunday 29 March 2026.
    process.env['TZ'] = 'Europe/London';
    const week = weekOf(at(25, 12, 0, 2), MONDAY);

    expect(week).toEqual({ from: at(23, 0, 0, 2), to: at(30, 0, 0, 2) });
    expect(week.to - week.from).toBe(7 * 24 * 60 * 60 * 1000 - 60 * 60 * 1000);
    // Sent in the first hour of the next Monday: next week's.
    expect(sentInWeek([sent(at(30, 0, 30, 2))], at(25, 12, 0, 2), MONDAY)).toBe(0);
  });

  it('counts the applications sent in the week, whatever stage they’re at now', () => {
    const cards = [
      sent(at(14, 0)),
      sent(at(16, 9)),
      sent(at(20, 23, 59)),
      // Last week's, next week's, and one saved this week but not sent.
      sent(at(13, 23, 59)),
      sent(at(21, 0)),
      saved(at(15)),
    ];

    expect(sentInWeek(cards, at(16), MONDAY)).toBe(3);
    // From Sunday the 13th, the 13th's counts and the 20th's is next week's.
    expect(sentInWeek(cards, at(16), SUNDAY)).toBe(3);
    expect(sentInWeek([], at(16), MONDAY)).toBe(0);
  });

  it('counts the week day by day, from its first day, and knows which is today', () => {
    const cards = [
      sent(at(14, 0)),
      sent(at(14, 23, 59)),
      sent(at(16, 9)),
      sent(at(20, 23, 59)),
      // Last week's, next week's, and one saved this week but not sent.
      sent(at(13, 23, 59)),
      sent(at(21, 0)),
      saved(at(15)),
    ];

    // Wednesday the 16th.
    expect(weekByDay(cards, at(16), MONDAY)).toEqual({
      sent: [2, 0, 1, 0, 0, 0, 1],
      today: 2,
      firstDay: MONDAY,
    });
    // From Sunday the 13th: its own counts, and the 20th is next week's.
    expect(weekByDay(cards, at(16), SUNDAY)).toEqual({
      sent: [1, 2, 0, 1, 0, 0, 0],
      today: 3,
      firstDay: SUNDAY,
    });
    expect(weekByDay([], at(20, 23, 59), MONDAY)).toEqual({
      sent: [0, 0, 0, 0, 0, 0, 0],
      today: 6,
      firstDay: MONDAY,
    });
  });

  it('keeps each day to its own midnight across a clock change', () => {
    // Clocks go forward in London early on Sunday 29 March 2026.
    process.env['TZ'] = 'Europe/London';
    const cards = [sent(at(29, 0, 30, 2)), sent(at(29, 23, 30, 2)), sent(at(30, 0, 30, 2))];

    expect(weekByDay(cards, at(29, 12, 0, 2), MONDAY)).toEqual({
      sent: [0, 0, 0, 0, 0, 0, 2],
      today: 6,
      firstDay: MONDAY,
    });
  });

  it('takes a whole number from 1 to 100 as the goal', () => {
    expect(goalOf('10')).toBe(10);
    expect(goalOf(' 1 ')).toBe(1);
    expect(goalOf('100')).toBe(100);
    for (const wrong of ['0', '101', '2.5', '-3', 'ten', '', '1e2']) {
      expect(goalOf(wrong)).toBeUndefined();
    }
  });
});
