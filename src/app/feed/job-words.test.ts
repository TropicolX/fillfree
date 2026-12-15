import { describe, expect, it } from 'vitest';
import { payWords, postedWords, workplaceWords } from './job-words';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 11, 12);

describe('a job’s facts, as its detail says them', () => {
  it('says its pay with the currency plain, a range or one end of one, for its span', () => {
    expect(payWords({ currency: 'SEK', min: 42_000, max: 48_000, per: 'month' })).toBe(
      // A no-break space keeps the currency with its amount.
      'SEK\u00a042,000\u00a0to\u00a0SEK\u00a048,000 a month',
    );
    expect(payWords({ currency: 'USD', min: 120_000, per: 'year' })).toBe('From US$120,000 a year');
    expect(payWords({ currency: 'GBP', max: 60_000, per: 'year' })).toBe('Up to £60,000 a year');
    expect(payWords({ currency: 'EUR', min: 45, max: 45, per: 'hour' })).toBe('€45 an hour');
    expect(payWords({ currency: 'CAD', min: 52.5, max: 60, per: 'hour' })).toBe(
      'CA$52.50\u00a0to\u00a0CA$60 an hour',
    );
  });

  it('says when it was posted, counting back from when the jobs were read', () => {
    expect(postedWords(NOW - DAY / 2, NOW)).toBe('Posted today');
    expect(postedWords(NOW + DAY, NOW)).toBe('Posted today');
    expect(postedWords(NOW - DAY, NOW)).toBe('Posted yesterday');
    expect(postedWords(NOW - 3 * DAY, NOW)).toBe('Posted 3 days ago');
    expect(postedWords(NOW - 7 * DAY, NOW)).toBe('Posted 1 week ago');
    expect(postedWords(NOW - 20 * DAY, NOW)).toBe('Posted 2 weeks ago');
    expect(postedWords(NOW - 31 * DAY, NOW)).toBe('Posted 1 month ago');
    expect(postedWords(NOW - 200 * DAY, NOW)).toBe('Posted 6 months ago');
    expect(postedWords(NOW - 400 * DAY, NOW)).toBe('Posted over a year ago');
  });

  it('says how it’s worked as the search’s filter does', () => {
    expect(workplaceWords('remote')).toBe('Remote');
    expect(workplaceWords('hybrid')).toBe('Hybrid');
    expect(workplaceWords('onsite')).toBe('On site');
  });
});
