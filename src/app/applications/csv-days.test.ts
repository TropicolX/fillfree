import { describe, expect, it } from 'vitest';
import { dayIn, orderIn, orderOfLanguage } from './csv-days';

describe('the days in a CSV to import', () => {
  it('reads a day written as 2026-12-03, a time after it dropped', () => {
    expect(dayIn('2026-12-03', 'day')).toBe('2026-12-03');
    expect(dayIn(' 2026-12-03T09:30:00Z ', 'day')).toBe('2026-12-03');
    expect(dayIn('2026-12-03 09:30', 'month')).toBe('2026-12-03');
    expect(dayIn('2026/12/3', 'day')).toBe('2026-12-03');
  });

  it('reads a day with its month named, as Notion and sheets write it', () => {
    // Notion's, a time after it, and the first of a range.
    expect(dayIn('December 3, 2026', 'day')).toBe('2026-12-03');
    expect(dayIn('December 3, 2026 9:30 AM', 'day')).toBe('2026-12-03');
    expect(dayIn('December 3, 2026 → December 5, 2026', 'day')).toBe('2026-12-03');
    expect(dayIn('Dec 3, 2026', 'month')).toBe('2026-12-03');
    expect(dayIn('Sept. 30, 2026', 'day')).toBe('2026-09-30');
    expect(dayIn('3 December 2026', 'month')).toBe('2026-12-03');
    expect(dayIn('3rd Dec 2026', 'day')).toBe('2026-12-03');
    expect(dayIn('Thursday, 3 December 2026', 'day')).toBe('2026-12-03');
    expect(dayIn('5 May 2026 → June 9, 2026', 'day')).toBe('2026-05-05');
  });

  it('reads a day in numbers in the order given, a year of two numbers this century', () => {
    expect(dayIn('03/04/2026', 'day')).toBe('2026-04-03');
    expect(dayIn('03/04/2026', 'month')).toBe('2026-03-04');
    expect(dayIn('3.4.2026', 'day')).toBe('2026-04-03');
    expect(dayIn('3-4-26', 'month')).toBe('2026-03-04');
    expect(dayIn('12/3/2026 14:05', 'month')).toBe('2026-12-03');
  });

  it('reads nothing that isn’t a real day', () => {
    expect(dayIn('2026-02-30', 'day')).toBeUndefined();
    expect(dayIn('2026-13-01', 'day')).toBeUndefined();
    expect(dayIn('2026-12-031', 'day')).toBeUndefined();
    expect(dayIn('13/04/2026', 'month')).toBeUndefined();
    expect(dayIn('3/4/202', 'day')).toBeUndefined();
    expect(dayIn('3/4-2026', 'day')).toBeUndefined();
    expect(dayIn('February 30, 2026', 'day')).toBeUndefined();
    expect(dayIn('December 2026', 'day')).toBeUndefined();
    expect(dayIn('', 'day')).toBeUndefined();
    expect(dayIn('soon', 'day')).toBeUndefined();
  });
});

describe('the order of a column’s days in numbers', () => {
  it('is said by a part past 12, the more of them where both are found', () => {
    expect(orderIn(['03/04/2026', '13/04/2026'])).toEqual({ said: 'day' });
    expect(orderIn(['03/04/2026', '04/13/2026'])).toEqual({ said: 'month' });
    expect(orderIn(['13/04/2026', '14/04/2026', '04/13/2026'])).toEqual({ said: 'day' });
  });

  it('is asked with the first that reads both ways, where none says', () => {
    expect(orderIn(['', '03/03/2026', ' 03/04/2026 ', '05/06/2026'])).toEqual({
      asked: '03/04/2026',
    });
    expect(orderIn(['13/04/2026', '04/13/2026', '05/06/2026'])).toEqual({
      asked: '05/06/2026',
    });
  });

  it('isn’t asked where no day is in numbers, or each reads the same both ways', () => {
    expect(orderIn(['2026-12-03', 'December 3, 2026', ''])).toBeUndefined();
    expect(orderIn(['03/03/2026', '11/11/2026'])).toBeUndefined();
  });

  it('is the browser language’s where it’s chosen for them', () => {
    expect(orderOfLanguage('en-GB')).toBe('day');
    expect(orderOfLanguage('de-DE')).toBe('day');
    expect(orderOfLanguage('en-US')).toBe('month');
  });
});
