import { describe, expect, it } from 'vitest';
import { shortDay } from './short-day';

describe('a day as a list says it', () => {
  it('says the day and month, with the year only where it isn’t this one', () => {
    const now = new Date(2026, 11, 4, 12).getTime();
    expect(shortDay(new Date(2026, 2, 9, 8).getTime(), now, 'en-GB')).toBe('9\u00a0Mar');
    expect(shortDay(new Date(2025, 11, 30, 8).getTime(), now, 'en-GB')).toBe(
      '30\u00a0Dec\u00a02025',
    );
  });
});
