import { describe, expect, it } from 'vitest';
import type { Step } from '../../tracker/record';
import { dayOf, dueOf, listOf } from './next-steps';

const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const HOUR = 60 * 60 * 1000;

const step = (id: string, over: Partial<Step> = {}): Step => ({
  id,
  words: `Step ${id}`,
  at: NOW - 10 * HOUR,
  ...over,
});

const ids = (steps: readonly Step[]) => steps.map(({ id }) => id);

describe('an application’s next steps in order', () => {
  it('lists what’s left by its day, those with none after, newest first', () => {
    const { todo } = listOf([
      step('none-old', { at: NOW - 9 * HOUR }),
      step('late', { due: '2026-12-20' }),
      step('none-new', { at: NOW - 2 * HOUR }),
      step('soon', { due: '2026-12-14' }),
    ]);
    expect(ids(todo)).toEqual(['soon', 'late', 'none-new', 'none-old']);
  });

  it('lists steps due the same day as they were added', () => {
    const { todo } = listOf([
      step('second', { due: '2026-12-14', at: NOW - HOUR }),
      step('first', { due: '2026-12-14', at: NOW - 3 * HOUR }),
    ]);
    expect(ids(todo)).toEqual(['first', 'second']);
  });

  it('lists what’s done apart, the latest done first', () => {
    const listed = listOf([
      step('left'),
      step('done-first', { doneAt: NOW - 5 * HOUR }),
      step('done-last', { doneAt: NOW - HOUR, due: '2026-12-01' }),
    ]);
    expect(ids(listed.todo)).toEqual(['left']);
    expect(ids(listed.done)).toEqual(['done-last', 'done-first']);
  });
});

describe('when a next step is due', () => {
  it('says its day, and that it’s overdue once that day has passed and it isn’t done', () => {
    expect(dueOf({ due: '2026-12-18' }, NOW, 'en-GB')).toEqual({
      words: 'Due 18\u00a0Dec',
      overdue: false,
      byToday: false,
    });
    // On its day, and the day before it, said as today and tomorrow.
    expect(dueOf({ due: '2026-12-12' }, NOW, 'en-GB')).toEqual({
      words: 'Due today',
      overdue: false,
      byToday: true,
    });
    expect(dueOf({ due: '2026-12-13' }, NOW, 'en-GB')).toEqual({
      words: 'Due tomorrow',
      overdue: false,
      byToday: false,
    });
    expect(dueOf({ due: '2026-12-11' }, NOW, 'en-GB')).toEqual({
      words: 'Overdue since 11\u00a0Dec',
      overdue: true,
      byToday: true,
    });
    expect(dueOf({ due: '2026-12-11', doneAt: NOW }, NOW, 'en-GB')).toEqual({
      words: 'Due 11\u00a0Dec',
      overdue: false,
      byToday: false,
    });
  });

  it('says the year of a day in another, and nothing for a step with no day', () => {
    expect(dueOf({ due: '2027-01-08' }, NOW, 'en-GB')?.words).toBe('Due 8\u00a0Jan\u00a02027');
    expect(dueOf({}, NOW)).toBeUndefined();
  });

  it('reads a moment as the day it is on the device', () => {
    expect(dayOf(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
    expect(dayOf(new Date(2026, 10, 30, 0, 1).getTime())).toBe('2026-11-30');
  });
});
