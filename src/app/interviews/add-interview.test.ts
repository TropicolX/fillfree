import { describe, expect, it } from 'vitest';
import {
  applicationOf,
  BLANK,
  daysFor,
  ELSEWHERE,
  interviewOf,
  LENGTHS,
  lengthWords,
  problemsOf,
} from './add-interview';

/* What "Add an interview" takes, and what's made of it. */

/** Saturday 12 December 2026, at 2 PM. */
const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const FILLED = { application: 'a1', title: '', day: '2026-12-15', time: '10:00' };

describe('what’s wrong with an interview added by hand', () => {
  it('is what’s missing, each in its own words, and nothing where it’s all there', () => {
    expect(problemsOf(BLANK, NOW)).toEqual({
      application: 'Choose an application.',
      day: 'Enter the day it’s on.',
      time: 'Enter the time it starts.',
    });
    expect(problemsOf(FILLED, NOW)).toEqual({});
    // A job that's not on the board needs its title.
    expect(problemsOf({ ...FILLED, application: ELSEWHERE, title: '  ' }, NOW)).toEqual({
      title: 'Enter the job’s title.',
    });
    expect(problemsOf({ ...FILLED, application: ELSEWHERE, title: 'Deck Officer' }, NOW)).toEqual(
      {},
    );
  });

  it('is a day the page wouldn’t show, or more than a year on', () => {
    expect(daysFor(NOW)).toEqual({ first: '2026-11-13', last: '2027-12-12' });
    const on = (day: string) => problemsOf({ ...FILLED, day }, NOW).day;
    expect(on('2026-11-12')).toBe('Pick a day in the last 30 days, or later.');
    expect(on('2026-11-13')).toBeUndefined();
    expect(on('2027-12-12')).toBeUndefined();
    expect(on('2027-12-13')).toBe('Pick a day in the next year.');
  });
});

describe('an interview added by hand', () => {
  it('is at its own day and time here, as long as they said, on its application', () => {
    expect(
      interviewOf(
        { day: '2026-12-15', time: '09:45', minutes: 90, place: ' 12 Quay Street ' },
        'a1',
      ),
    ).toEqual({
      recordId: 'a1',
      start: new Date(2026, 11, 15, 9, 45).getTime(),
      end: new Date(2026, 11, 15, 11, 15).getTime(),
      place: '12 Quay Street',
    });
  });

  it('comes with an application at Interviewing where the job’s not on the board', () => {
    expect(applicationOf({ title: ' Deck Officer ', company: ' Island Lines ' })).toEqual({
      title: 'Deck Officer',
      company: 'Island Lines',
      stage: 'interviewing',
    });
    expect(applicationOf({ title: 'Deck Officer', company: ' ' })).toEqual({
      title: 'Deck Officer',
      stage: 'interviewing',
    });
  });

  it('says how long in hours and minutes', () => {
    expect(LENGTHS.map(lengthWords)).toEqual([
      '15 minutes',
      '30 minutes',
      '45 minutes',
      '1 hour',
      '1 hour 30 minutes',
      '2 hours',
      '3 hours',
      '4 hours',
    ]);
  });
});
