import { describe, expect, it } from 'vitest';
import type { KeptInterview } from '../../calendars/kept-interviews';
import { CALENDAR_READ, headSentence, lineOf, NO_CALENDAR } from './head-words';
import type { Listed } from './interviews-read';

/* What the Interviews head says: how many are coming up, and the next one or what's waiting. */

// In their own time zone, whatever it is.
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime();
const NOW = at(15, 9);

const listed = (over: Partial<KeptInterview>, company?: string): Listed => ({
  interview: {
    uid: 'one',
    calendarId: 'calendar-1',
    recordId: 'a1',
    title: 'Fleet Planner interview',
    start: at(16, 14),
    end: at(16, 14, 45),
    place: '',
    people: [],
    foundAt: NOW,
    ...over,
  },
  application: {
    id: 'a1',
    title: 'Fleet Planner',
    ...(company === undefined ? {} : { company }),
  },
  contacts: [],
});

/**
 * How many aren’t on the board and how many calendars; of the first, those still coming up, none
 * unless said.
 */
const waiting = (unplaced: number, calendars: number, unplacedComing = 0) => ({
  unplaced,
  unplacedComing,
  calendars,
});

describe('the Interviews head’s line', () => {
  it('says how many are coming up, whatever’s done', () => {
    expect(lineOf(1, 4)).toEqual({ number: '1', words: 'coming up.' });
    expect(lineOf(1200, 0, 'en-GB')).toEqual({ number: '1,200', words: 'coming up.' });
  });

  it('says how many are done where none is coming up, never none', () => {
    expect(lineOf(0, 3)).toEqual({ number: '3', words: 'done.' });
    expect(lineOf(0, 1)).toEqual({ number: '1', words: 'done.' });
  });
});

describe('the Interviews head’s sentence', () => {
  it('names the next one and its company, then when it is as its card says it', () => {
    expect(headSentence(listed({}, 'Northwind Freight'), waiting(0, 1), NOW, 'en-GB')).toBe(
      'Next: Fleet Planner at Northwind Freight. Tomorrow\u00a0· Wed\u00a016\u00a0Dec, 14:00\u00a0to\u00a014:45.',
    );
  });

  it('leaves out the company where the application has none, or only spaces', () => {
    expect(headSentence(listed({}), waiting(0, 1), NOW, 'en-GB')).toBe(
      'Next: Fleet Planner. Tomorrow\u00a0· Wed\u00a016\u00a0Dec, 14:00\u00a0to\u00a014:45.',
    );
    expect(headSentence(listed({}, '  '), waiting(0, 1), NOW, 'en-GB')).toBe(
      'Next: Fleet Planner. Tomorrow\u00a0· Wed\u00a016\u00a0Dec, 14:00\u00a0to\u00a014:45.',
    );
  });

  it('says today for one under way, and only its time for one that began on an earlier day', () => {
    expect(
      headSentence(
        listed({ start: at(15, 8, 30), end: at(15, 9, 30) }),
        waiting(0, 1),
        NOW,
        'en-GB',
      ),
    ).toBe('Next: Fleet Planner. Today\u00a0· Tue\u00a015\u00a0Dec, 08:30\u00a0to\u00a009:30.');
    expect(
      headSentence(listed({ start: at(14, 9), end: at(15, 17) }), waiting(0, 1), NOW, 'en-GB'),
    ).toBe('Next: Fleet Planner. Mon\u00a014\u00a0Dec, 09:00 to\u00a0Tue\u00a015\u00a0Dec, 17:00.');
  });

  it('after the next one, says how many more coming up aren’t on the board, so the line’s count adds up', () => {
    expect(headSentence(listed({}), waiting(1, 1, 1), NOW, 'en-GB')).toBe(
      'Next: Fleet Planner. Tomorrow\u00a0· Wed\u00a016\u00a0Dec, 14:00\u00a0to\u00a014:45. ' +
        '1 more isn’t on your board yet.',
    );
    expect(headSentence(listed({}), waiting(3, 1, 2), NOW, 'en-GB')).toBe(
      'Next: Fleet Planner. Tomorrow\u00a0· Wed\u00a016\u00a0Dec, 14:00\u00a0to\u00a014:45. ' +
        '2 more aren’t on your board yet.',
    );
    // Those off the board that are over aren't in the line's count, so not in its sum.
    expect(headSentence(listed({}), waiting(2, 1, 0), NOW, 'en-GB')).toBe(
      'Next: Fleet Planner. Tomorrow\u00a0· Wed\u00a016\u00a0Dec, 14:00\u00a0to\u00a014:45.',
    );
  });

  it('with none on an application, says how many in the calendar aren’t on the board', () => {
    expect(headSentence(undefined, waiting(1, 1), NOW)).toBe(
      '1 in your calendar isn’t on your board. Add it, or choose its application.',
    );
    expect(headSentence(undefined, waiting(3, 0), NOW)).toBe(
      '3 in your calendar aren’t on your board. Add each, or choose its application.',
    );
  });

  it('with nothing waiting, says how the calendar is read, or what one gives where there’s none', () => {
    expect(headSentence(undefined, waiting(0, 1), NOW)).toBe(CALENDAR_READ);
    expect(headSentence(undefined, waiting(0, 0), NOW)).toBe(NO_CALENDAR);
  });
});
