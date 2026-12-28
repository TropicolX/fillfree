import { describe, expect, it } from 'vitest';
import { currencyFor, PAY, payAsked } from './pay';

/* The pay a sentence asks for, as the least a year. */

const PATTERN = new RegExp(`(?<![\\p{L}\\p{N}])${PAY}(?![\\p{L}\\p{N}])`, 'giu');
/** The first pay a sentence says. */
const read = (sentence: string) => {
  for (const found of sentence.matchAll(PATTERN)) {
    const pay = payAsked(found);
    if (pay !== undefined) return [pay.atLeast, pay.mark, found[0].trim()];
  }
  return undefined;
};

describe('the pay a sentence asks for', () => {
  it('is read however the amount’s written', () => {
    for (const [said, atLeast, mark] of [
      ['£60k', 60_000, 'GBP'],
      ['£60,000', 60_000, 'GBP'],
      ['60.000 €', 60_000, 'EUR'],
      ['€ 60 000', 60_000, 'EUR'],
      ['60k gbp', 60_000, 'GBP'],
      ['SEK 600k', 600_000, 'SEK'],
      ['1.200.000 SEK', 1_200_000, 'SEK'],
      ['70 thousand pounds', 70_000, 'GBP'],
      ['80k€', 80_000, 'EUR'],
      ['A$120k', 120_000, 'AUD'],
      ['C$120k', 120_000, 'CAD'],
      ['us$120k', 120_000, 'USD'],
      ['$120k', 120_000, '$'],
      ['120k dollars', 120_000, '$'],
      ['60 grand', 60_000, undefined],
      ['62.5k', 62_500, undefined],
    ] as const) {
      expect(read(said), said).toEqual([atLeast, mark, said]);
    }
  });

  it('is in any currency, by its sign, its name or its code', () => {
    for (const [mark, signs] of Object.entries({
      GBP: ['£', 'GBP', 'gbp'],
      EUR: ['€', 'eur'],
      $: ['$'],
      USD: ['US$', 'usd'],
      CAD: ['C$', 'CA$', 'cad'],
      AUD: ['A$', 'AU$', 'aud'],
      NZD: ['NZ$', 'nzd'],
      SGD: ['S$', 'sgd'],
      INR: ['₹', 'inr'],
      CHF: ['chf'],
      SEK: ['sek'],
    })) {
      for (const sign of signs)
        expect(read(`${sign}90k`), sign).toEqual([90_000, mark, `${sign}90k`]);
    }
    for (const [mark, names] of Object.entries({
      GBP: ['pounds', 'pound', 'quid', '£'],
      EUR: ['euros', 'euro', '€'],
      $: ['dollars', 'dollar'],
      INR: ['rupees'],
      PLN: ['zł', 'PLN'],
    })) {
      for (const name of names) {
        expect(read(`90,000 ${name}`), name).toEqual([90_000, mark, `90,000 ${name}`]);
      }
    }
    // The start of a word is none: "90k eurobonds".
    expect(read('90k eurobonds')).toEqual([90_000, undefined, '90k']);
  });

  it('takes the words that go with it', () => {
    for (const said of [
      'over £60k',
      'paying more than £60k',
      'with a salary of at least £60k',
      'above £60k a year',
      '£60k+',
      '£60k or more',
      '>£60k',
      'min £60k pa',
      'minimum £60k plus',
      'pays from £60k',
      'salaries of £60k',
      'earning at least £60k or above',
      'starting at £60k',
      '≥ £60k salary',
      '>= £60k pay',
      '£60k per annum',
      '£60k/yr',
      '£60k+ a year',
      'an earning of £60k',
    ]) {
      expect(read(`Purser ${said} in Kiel`), said).toEqual([60_000, 'GBP', said]);
    }
  });

  it('is the least of a range', () => {
    for (const said of [
      '£60k-£80k',
      '£60k to £80k',
      '£60k+ to £80k+',
      '£60k – 80k',
      '60-80k GBP',
      'between £60k and £80k',
    ]) {
      expect(read(said), said).toEqual([60_000, 'GBP', said]);
    }
  });

  it('is a year’s, from any other time', () => {
    expect(read('€500 a day')).toEqual([130_000, 'EUR', '€500 a day']);
    expect(read('£600/day')).toEqual([156_000, 'GBP', '£600/day']);
    expect(read('$50 an hour')).toEqual([104_000, '$', '$50 an hour']);
    expect(read('$50/hr')).toEqual([104_000, '$', '$50/hr']);
    expect(read('£900 per week')).toEqual([46_800, 'GBP', '£900 per week']);
    expect(read('€4000 a month')).toEqual([48_000, 'EUR', '€4000 a month']);
    // Too little for a year's, so it's a month's.
    expect(read('over €4,500')).toEqual([54_000, 'EUR', 'over €4,500']);
    expect(read('over €12,000')).toEqual([12_000, 'EUR', 'over €12,000']);
    expect(read('€500 A DAY')).toEqual([130_000, 'EUR', '€500 A DAY']);
    expect(read('£333.33 a month')).toEqual([4_000, 'GBP', '£333.33 a month']);
    expect(read('£9,000 a year')).toEqual([9_000, 'GBP', '£9,000 a year']);
  });

  it('is a bare number only where that’s said to be pay', () => {
    expect(read('salary 45000')).toEqual([45_000, undefined, 'salary 45000']);
    for (const said of [
      ...['paying', 'Earning', 'min', 'at least', 'between', 'over', 'above', 'more than', '>'],
    ]) {
      expect(read(`${said} 45,000`), said).toEqual([45_000, undefined, `${said} 45,000`]);
    }
    for (const none of [
      'Purser 45000',
      'starting 2027',
      'salary between 2026 and 2027',
      'over 5 years',
      '24 hours',
      '£40',
      '401k',
    ]) {
      expect(read(none), none).toBeUndefined();
    }
  });

  it('isn’t the most they’d take', () => {
    for (const said of [
      ...['under £60k', 'Below £60k', 'up to £60k', 'less than 60k', 'max of £60k', '<£60k'],
    ]) {
      expect(read(said), said).toBeUndefined();
    }
  });
});

describe('the currency it’s in', () => {
  it('is its mark’s, or the commonest the jobs are paid in', () => {
    expect(currencyFor('SEK', ['EUR'])).toBe('SEK');
    expect(currencyFor(undefined, ['EUR', 'USD'])).toBe('EUR');
    expect(currencyFor(undefined, [])).toBe('USD');
  });

  it('is one of the dollars for “$”', () => {
    expect(currencyFor('$', ['EUR', 'CAD', 'USD'])).toBe('CAD');
    for (const code of ['AUD', 'NZD', 'SGD']) {
      expect(currencyFor('$', ['EUR', code])).toBe(code);
    }
    expect(currencyFor('$', ['EUR'])).toBe('USD');
  });
});
