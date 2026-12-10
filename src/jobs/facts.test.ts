import { describe, expect, it } from 'vitest';
import { momentOf, payOf, workplaceOf } from './facts';

/* What sources say of a job beyond its words, in the shapes their public APIs gave on 2026-12-10. */

describe('what a source says of a job', () => {
  it('reads when it was posted from an ISO date or time, or milliseconds, and nothing else', () => {
    expect(momentOf('2026-11-29T08:41:19.683+00:00')).toBe(Date.UTC(2026, 10, 29, 8, 41, 19, 683));
    expect(momentOf('2026-11-28T09:00:00-05:00')).toBe(Date.UTC(2026, 10, 28, 14));
    expect(momentOf('2026-11-26')).toBe(Date.UTC(2026, 10, 26));
    expect(momentOf(Date.UTC(2026, 10, 27, 9))).toBe(Date.UTC(2026, 10, 27, 9));
    for (const odd of ['last week', '', -1, 0, 1.5, Number.NaN, null, undefined, {}]) {
      expect(momentOf(odd)).toBeUndefined();
    }
  });

  it('reads how it’s worked from each source’s word for it', () => {
    expect(
      ['Remote', 'remote', 'Hybrid', 'hybrid', 'OnSite', 'onsite', 'on-site'].map(workplaceOf),
    ).toEqual(['remote', 'remote', 'hybrid', 'hybrid', 'onsite', 'onsite', 'onsite']);
    for (const odd of ['unspecified', 'Flexible', '', null, undefined, true]) {
      expect(workplaceOf(odd)).toBeUndefined();
    }
  });

  it('reads pay as a range or one end of one, in a currency, for a span of time', () => {
    expect(payOf({ currency: 'USD', min: 196000, max: 242000, per: 'per-year-salary' })).toEqual({
      currency: 'USD',
      min: 196000,
      max: 242000,
      per: 'year',
    });
    expect(payOf({ currency: 'SEK', min: 520000, max: 600000, per: '1 YEAR' })).toEqual({
      currency: 'SEK',
      min: 520000,
      max: 600000,
      per: 'year',
    });
    expect(payOf({ currency: 'gbp', min: 18, max: null, per: 'per-hour-wage' })).toEqual({
      currency: 'GBP',
      min: 18,
      per: 'hour',
    });
    expect(payOf({ currency: 'EUR', min: 0, max: 4200, per: 'per-month-salary' })).toEqual({
      currency: 'EUR',
      max: 4200,
      per: 'month',
    });
  });

  it('reads no pay where none is given, or a part of it can’t be read', () => {
    const year = { currency: 'USD', min: 100000, max: 120000, per: 'per-year-salary' };
    expect(payOf({ ...year, min: 0, max: 0 })).toBeUndefined();
    expect(payOf({ ...year, min: null, max: null })).toBeUndefined();
    expect(payOf({ ...year, min: 120000, max: 100000 })).toBeUndefined();
    expect(payOf({ ...year, min: '100000' })).toEqual({ ...year, min: undefined, per: 'year' });
    expect(payOf({ ...year, currency: 'US$' })).toBeUndefined();
    expect(payOf({ ...year, currency: null })).toBeUndefined();
    expect(payOf({ ...year, per: 'one-time' })).toBeUndefined();
    expect(payOf({ ...year, per: 'NONE' })).toBeUndefined();
    // A span of more than one, or part of one, isn't a span's pay.
    for (const per of ['2 WEEK', '6 MONTH', '0.5 MONTH']) {
      expect(payOf({ ...year, per })).toBeUndefined();
    }
  });
});
