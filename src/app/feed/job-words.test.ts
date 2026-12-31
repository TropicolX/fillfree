import { describe, expect, it } from 'vitest';
import type { BoardFacts } from '../../job-board/job';
import type { Said } from '../../job-board/listed';
import type { Pay } from '../../jobs/facts';
import {
  movingOnRow,
  movingWords,
  needsVisa,
  othersWords,
  placesWords,
  payShort,
  payWords,
  postedWords,
  workplaceWords,
} from './job-words';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 11, 12);

/** A row's pay, its units read as "K" and "M": some ICU versions write "k" and "m". */
const short = (pay: Pay) => payShort(pay).replace(/(?<=\d)[km]\b/g, (unit) => unit.toUpperCase());

describe('a job’s facts, as its detail says them', () => {
  it('says in how many more places it is, or how many openings there are in its own', () => {
    expect(othersWords({ count: 5_058, places: 1_204 })).toBe('1,204 more places');
    expect(othersWords({ count: 3, places: 1 })).toBe('1 more place');
    expect(othersWords({ count: 1, places: 0 })).toBe('2 openings');
  });

  it('says in how many places it is in all, its own among them', () => {
    expect(placesWords({ count: 5_058, places: 1_204 }, 'Ystad, Sweden')).toBe('1,205 places');
    expect(placesWords({ count: 1, places: 1 }, 'Ystad; Kiel')).toBe('3 places');
  });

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

  it('says its pay short on its row: thousands as K, under a thousand as money is written', () => {
    expect(short({ currency: 'NOK', min: 620_000, max: 710_000, per: 'year' })).toBe(
      'NOK\u00a0620\u2013710K a year',
    );
    expect(short({ currency: 'SEK', min: 42_000, max: 48_000, per: 'month' })).toBe(
      'SEK\u00a042\u201348K a month',
    );
    expect(short({ currency: 'USD', min: 1_200_000, max: 1_500_000, per: 'year' })).toBe(
      'US$1.2\u20131.5M a year',
    );
    expect(short({ currency: 'CAD', min: 52.5, max: 60, per: 'hour' })).toBe(
      'CA$52.50\u201360 an hour',
    );
    expect(short({ currency: 'GBP', min: 38_000, per: 'year' })).toBe('From £38K a year');
    expect(short({ currency: 'USD', max: 30, per: 'hour' })).toBe('Up to US$30 an hour');
    expect(short({ currency: 'EUR', min: 45, max: 45, per: 'hour' })).toBe('€45 an hour');
    expect(short({ currency: 'NOK', min: 900_000, max: 1_200_000, per: 'year' })).toBe(
      'NOK\u00a0900K \u2013 NOK\u00a01.2M a year',
    );
    expect(short({ currency: 'SEK', min: 40_000, max: 40_040, per: 'year' })).toBe(
      '~SEK\u00a040K a year',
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

  it('says what its posting does of a visa and moving, and nothing where it doesn’t', () => {
    const at = { countries: ['US', 'CA'], regions: [], remote: false };
    expect(movingWords(undefined)).toBe('');
    expect(movingWords(at)).toBe('');
    expect(movingWords({ ...at, visa: 'yes' })).toBe('Sponsors a visa');
    expect(movingWords({ ...at, relocation: true })).toBe('Helps with moving');
    expect(movingWords({ ...at, visa: 'yes', relocation: true })).toBe(
      'Sponsors a visa, helps with moving',
    );
    expect(movingWords({ ...at, visa: 'no' })).toBe('Doesn’t sponsor a visa');
  });

  it('says on its row that it sponsors none only to someone who’d need it', () => {
    const at: BoardFacts = { countries: ['US', 'CA'], regions: [], remote: false, visa: 'no' };
    expect(movingOnRow(at, ['SE'])).toBe('Doesn’t sponsor a visa');
    expect(movingOnRow({ ...at, relocation: true }, ['SE'])).toBe(
      'Doesn’t sponsor a visa, helps with moving',
    );
    // They can work in one of its countries, or it isn't known where they can, or where it is.
    expect(movingOnRow(at, ['SE', 'CA'])).toBe('');
    expect(movingOnRow({ ...at, relocation: true }, ['CA'])).toBe('Helps with moving');
    // A region they can work in takes in its countries, and no others.
    expect(movingOnRow({ ...at, countries: ['DE'] }, ['EU'])).toBe('');
    expect(movingOnRow({ ...at, countries: ['GB'] }, ['EU'])).toBe('Doesn’t sponsor a visa');
    expect(movingOnRow(at, [])).toBe('');
    expect(movingOnRow({ ...at, countries: [] }, ['SE'])).toBe('');
    expect(movingOnRow({ ...at, visa: 'yes' }, [])).toBe('Sponsors a visa');
    expect(movingOnRow(undefined, ['SE'])).toBe('');
  });

  it('says on its row that its employer could sponsor one only to someone who’d need it, where its posting doesn’t say', () => {
    const at: Said = {
      countries: ['GB'],
      regions: [],
      remote: false,
      licensed: { GB: 'Northwind Freight UK Ltd' },
    };
    expect(movingOnRow(at, ['SE'])).toBe('Could sponsor a visa');
    expect(movingOnRow({ ...at, relocation: true }, ['SE'])).toBe(
      'Helps with moving, could sponsor a visa',
    );
    expect(movingOnRow({ ...at, visa: 'yes' }, ['SE'])).toBe('Sponsors a visa');
    expect(movingOnRow({ ...at, visa: 'no' }, ['SE'])).toBe('Doesn’t sponsor a visa');
    expect(movingOnRow(at, ['GB'])).toBe('');
    expect(movingOnRow(at, [])).toBe('');
  });

  it('knows who’d need a visa, where both its countries and theirs are known', () => {
    const at: Said = { countries: ['DE', 'GB'], regions: [], remote: false };
    expect(needsVisa(at, ['US'])).toBe(true);
    expect(needsVisa(at, ['US', 'GB'])).toBe(false);
    expect(needsVisa(at, ['EU'])).toBe(false);
    expect(needsVisa(at, [])).toBeUndefined();
    expect(needsVisa({ ...at, countries: [] }, ['US'])).toBeUndefined();
    expect(needsVisa(undefined, ['US'])).toBeUndefined();
  });

  it('says how it’s worked as the search’s filter does', () => {
    expect(workplaceWords('remote')).toBe('Remote');
    expect(workplaceWords('hybrid')).toBe('Hybrid');
    expect(workplaceWords('onsite')).toBe('On site');
  });
});
