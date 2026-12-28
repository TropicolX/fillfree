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
      ['€62,5k', 62_500, 'EUR'],
      ["CHF 600'000", 600_000, 'CHF'],
      ['CHF 600’000', 600_000, 'CHF'],
      ['kr 600\u00a0000', 600_000, 'kr'],
      ['kr 1\u202f600\u202f000', 1_600_000, 'kr'],
      ['£60,000.50', 60_001, 'GBP'],
      ['60.000,25 €', 60_000, 'EUR'],
    ] as const) {
      expect(read(said), said).toEqual([atLeast, mark, said]);
    }
    expect(read('$1,250.00 per week')).toEqual([65_000, '$', '$1,250.00 per week']);
  });

  it('is never a part of a longer number', () => {
    for (const none of [
      'paying 50,000,000 ₩',
      'paying 600 000 ₩',
      '₹12,00,000',
      '£60,0000',
      '£1.5m',
      '60,0,60k',
    ]) {
      expect(read(none), none).toBeUndefined();
    }
    // Nor one with every separator there is.
    expect(read('£1,000.000,000')).toBeUndefined();
    // Two numbers are two.
    expect(read('starting 2027 600k')).toEqual([600_000, undefined, '600k']);
    expect(read('£45,000, 300 days')).toEqual([45_000, 'GBP', '£45,000']);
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
      HKD: ['HK$', 'hkd'],
      BRL: ['R$', 'brl'],
      INR: ['₹', 'inr'],
      NGN: ['₦', 'ngn'],
      JPY: ['¥', 'jpy'],
      ILS: ['₪', 'ils'],
      kr: ['kr'],
      CHF: ['chf'],
      SEK: ['sek'],
      NOK: ['nok'],
      DKK: ['dkk'],
      CZK: ['czk'],
      MXN: ['mxn'],
      ZAR: ['zar'],
      AED: ['aed'],
    })) {
      for (const sign of signs)
        expect(read(`${sign}90k`), sign).toEqual([90_000, mark, `${sign}90k`]);
    }
    for (const [mark, names] of Object.entries({
      GBP: ['pounds', 'pound', 'quid', '£'],
      EUR: ['euros', 'euro', '€'],
      $: ['dollars', 'dollar'],
      INR: ['rupees'],
      NGN: ['naira'],
      JPY: ['yen'],
      CHF: ['francs'],
      kr: ['kr', 'kronor', 'kroner'],
      PLN: ['zł', 'PLN'],
    })) {
      for (const name of names) {
        expect(read(`90,000 ${name}`), name).toEqual([90_000, mark, `90,000 ${name}`]);
      }
    }
    // The start of a word is none: "90k eurobonds".
    expect(read('90k eurobonds')).toEqual([90_000, undefined, '90k']);
    // A sign that isn't here is some other currency, not none.
    for (const none of ['₺500k', '₺ 500k', 'MX$90k', '90k₺', '90k ₺']) {
      expect(read(none), none).toBeUndefined();
    }
  });

  it('is in the currency a code says, beside a sign of several', () => {
    for (const said of ['$120k CAD', 'CAD $120k', 'CAD$120k', 'C$120k', '$120k-$140k CAD']) {
      expect(read(said), said).toEqual([120_000, 'CAD', said]);
    }
    expect(read('£60k CAD')).toEqual([60_000, 'GBP', '£60k CAD']);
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
      '£60k annual salary',
      'an earning of £60k',
      'min. £60k',
      'salary: £60k',
      'no less than £60k',
      'not less than £60k',
      'nothing less than £60k',
      'no lower than £60k',
      'not under £60k',
      'nothing below £60k',
    ]) {
      expect(read(`Purser ${said} in Kiel`), said).toEqual([60_000, 'GBP', said]);
    }
  });

  it('is the least of a range', () => {
    for (const said of ['£60,000 to £80k', '60,000-80k GBP', '£60,000 and 10k bonus']) {
      expect(read(said)?.slice(0, 2), said).toEqual([60_000, 'GBP']);
    }
    for (const said of [
      '£60k-£80k',
      '£60k to £80k',
      '£60k+ to £80k+',
      '£60k – 80k',
      '60-80k GBP',
      'between £60k and £80k',
      'from £60k up to £80k',
    ]) {
      expect(read(said), said).toEqual([60_000, 'GBP', said]);
    }
    // The top's "k" is the least's too only where that's the smaller number.
    for (const [said, atLeast] of [
      ['£600 to £1k a day', 156_000],
      ['£600-£1k a week', 31_200],
      ['£1-2k a day', 260_000],
      ['£600-1.5k weekly', 31_200],
    ] as const) {
      expect(read(said), said).toEqual([atLeast, 'GBP', said]);
    }
    expect(read('£50 and 10k bonus')).toBeUndefined();
  });

  it('is a year’s, from any other time', () => {
    expect(read('€500 a day')).toEqual([130_000, 'EUR', '€500 a day']);
    expect(read('£600/day')).toEqual([156_000, 'GBP', '£600/day']);
    expect(read('$50 an hour')).toEqual([104_000, '$', '$50 an hour']);
    for (const each of ['daily', 'a day', 'per day', '/day', 'DAILY']) {
      expect(read(`£600 ${each}`), each).toEqual([156_000, 'GBP', `£600 ${each}`]);
    }
    for (const each of [' hourly', '/h', ' per hour', '/hr']) {
      expect(read(`$50${each}`), each).toEqual([104_000, '$', `$50${each}`]);
    }
    for (const each of [' weekly', '/wk', '/week']) {
      expect(read(`$2,000${each}`), each).toEqual([104_000, '$', `$2,000${each}`]);
    }
    for (const each of [' monthly', '/mo', ' a month']) {
      expect(read(`£20,000${each}`), each).toEqual([240_000, 'GBP', `£20,000${each}`]);
    }
    for (const each of [' yearly', ' annually', '/yr', ' per annum']) {
      expect(read(`£9,000${each}`), each).toEqual([9_000, 'GBP', `£9,000${each}`]);
    }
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
      ...[
        'paying',
        'pay of',
        'Earning',
        'min',
        'at least',
        'between',
        'over',
        'above',
        'more than',
        'no less than',
        'no lower than',
        'not under',
        'not below',
        '>',
      ],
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
      // Under a year's, with nothing to say it's a month's either.
      'over 4,500',
    ]) {
      expect(read(none), none).toBeUndefined();
    }
  });

  it('is a bare number with a time, even one that could be a year', () => {
    expect(read('paying 2000 a month')).toEqual([24_000, undefined, 'paying 2000 a month']);
    expect(read('over 2000 a month')).toEqual([24_000, undefined, 'over 2000 a month']);
    expect(read('£2000')).toEqual([24_000, 'GBP', '£2000']);
    expect(read('2000 a month')).toBeUndefined();
  });

  it('isn’t a count of something else, nor a company’s own money', () => {
    for (const none of [
      ...['over 700 employees', 'at least 1,000 people', 'over 10,000 users', '5k employees'],
      ...['100k+ monthly users', '100k or more users', 'over 20,000 hours', '10k active customers'],
      ...['$500 million', '£500m', '$900 bn'],
    ]) {
      expect(read(none), none).toBeUndefined();
    }
    for (const counted of [
      ...['employees', 'people', 'staff', 'workers', 'users', 'customers', 'clients', 'members'],
      ...['subscribers', 'followers', 'students', 'players', 'downloads', 'stars', 'hours'],
      ...['daily users', 'paying users', 'people in Kiel', 'staff at sea', 'staff and pursers'],
    ]) {
      expect(read(`over 60k ${counted}`), counted).toBeUndefined();
    }
    for (const million of ['m', ' mn', ' million', 'bn', ' billion']) {
      expect(read(`£900${million}`), million).toBeUndefined();
    }
    expect(read('£900 mooring')).toEqual([10_800, 'GBP', '£900']);
    expect(read('150k staff engineer')).toEqual([150_000, undefined, '150k']);
    expect(read('90k people operations')).toEqual([90_000, undefined, '90k']);
    expect(read('90k people working')).toBeUndefined();
    for (const word of [
      ...['in', 'at', 'and', 'or', 'who', 'that', 'which', 'with', 'working', 'on', 'for'],
      ...['across', 'to', 'worldwide', 'globally'],
    ]) {
      expect(read(`over 10,000 people ${word} sea`), word).toBeUndefined();
    }
    expect(read('150k staff forester')).toEqual([150_000, undefined, '150k']);
    // Which one that's marked or said to be pay isn't either.
    expect(read('£60k staff')).toEqual([60_000, 'GBP', '£60k']);
    expect(read('paying 60k staff')).toEqual([60_000, undefined, 'paying 60k']);
  });

  it('isn’t the most they’d take', () => {
    for (const said of [
      ...['under £60k', 'Below £60k', 'up to £60k', 'less than 60k', 'max of £60k', '<£60k'],
      ...['maximum £60k', 'at most £60k', 'lower than £60k', 'capped at £60k', '≤£60k', '<= £60k'],
      ...['no more than £60k', 'not over £60k', 'Not above 60k', '£60k max', '£60k Maximum'],
      ...['£60k tops', '£60k at most', '£60k or less', '£60k or under', '£60k or below'],
      ...['£60k or lower', 'max. £60k', 'max: £60k', 'maximum salary: £60k', 'under: £60k'],
      ...['at the most £60k', '£60k at the most', 'not exceeding £60k', 'nothing over £60k'],
    ]) {
      expect(read(said), said).toBeUndefined();
    }
    // Only as a word: "founder" ends in one, and "topsail" starts with one.
    expect(read('founder £60k')).toEqual([60_000, 'GBP', '£60k']);
    expect(read('£60k topsail maker')).toEqual([60_000, 'GBP', '£60k']);
    expect(read('casino paying over £60k')).toEqual([60_000, 'GBP', 'paying over £60k']);
    expect(read('no £60k')).toEqual([60_000, 'GBP', '£60k']);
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
    expect(currencyFor('kr', ['EUR', 'NOK', 'SEK'])).toBe('NOK');
    expect(currencyFor('kr', ['EUR'])).toBe('SEK');
    for (const code of ['AUD', 'NZD', 'SGD', 'HKD']) {
      expect(currencyFor('$', ['EUR', code])).toBe(code);
    }
    expect(currencyFor('$', ['EUR'])).toBe('USD');
  });
});
