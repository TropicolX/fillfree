import { describe, expect, it } from 'vitest';
import {
  applicationOf,
  BLANK,
  daysFor,
  ELSEWHERE,
  givenOf,
  interviewOf,
  LENGTHS,
  lengthsWith,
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

describe('an interview of theirs, to edit', () => {
  const HELD = {
    start: new Date(2026, 11, 15, 9, 5).getTime(),
    end: new Date(2026, 11, 15, 9, 55).getTime(),
    place: '12 Quay Street',
  };

  it('fills the fields with what it holds, and is the same given back as it is', () => {
    const given = givenOf(HELD, 'a1');
    expect(given).toEqual({
      application: 'a1',
      title: '',
      company: '',
      day: '2026-12-15',
      time: '09:05',
      minutes: 50,
      place: '12 Quay Street',
    });
    expect(interviewOf(given, 'a1')).toEqual({ recordId: 'a1', ...HELD });
  });

  it('has its own length among those offered, in order', () => {
    expect(lengthsWith(60)).toEqual(LENGTHS);
    expect(lengthsWith(50)).toEqual([15, 30, 45, 50, 60, 90, 120, 180, 240]);
  });

  it('can stay on the day it was on, however long ago or far off, and move only to one that’s taken', () => {
    const on = (day: string, was: string) => problemsOf({ ...FILLED, day }, NOW, was).day;
    expect(on('2026-10-01', '2026-10-01')).toBeUndefined();
    expect(on('2028-01-01', '2028-01-01')).toBeUndefined();
    expect(on('2026-10-02', '2026-10-01')).toBe('Pick a day in the last 30 days, or later.');
    // What the browser's own picker offers has it too.
    expect(daysFor(NOW, '2026-10-01')).toEqual({ first: '2026-10-01', last: '2027-12-12' });
    expect(daysFor(NOW, '2028-01-01')).toEqual({ first: '2026-11-13', last: '2028-01-01' });
    expect(daysFor(NOW, '2026-12-15')).toEqual(daysFor(NOW));
  });
});
