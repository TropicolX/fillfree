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
      'paying 50,000,000 ₮',
      'paying 600 000 ₮',
      '₹12,00,000',
      '£60,0000',
      '£1.5m',
      '60,0,60k',
      '£66,600,6',
      "paying 3'60k",
    ]) {
      expect(read(none), none).toBeUndefined();
    }
    // A percentage is none of it, nor is a number after one that's whole.
    for (const said of ['£60,000 100% remote', '60000 GBP 100% remote', '£60,000 401 days']) {
      expect(read(said)?.slice(0, 2), said).toEqual([60_000, 'GBP']);
    }
    expect(read('paying 60000 100% remote')).toEqual([60_000, undefined, 'paying 60000']);
    expect(read('over €500 100% remote')).toEqual([6_000, 'EUR', 'over €500']);
    expect(read('£900 2027 start')).toEqual([10_800, 'GBP', '£900']);
    expect(read('over 60% remote')).toBeUndefined();
    expect(read('over 60,000 % of')).toBeUndefined();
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
      GBP: ['pounds', 'pound', 'quid', '£', 'pounds sterling', 'British pounds'],
      EUR: ['euros', 'euro', '€'],
      $: ['dollars', 'dollar'],
      USD: ['US dollars', 'US dollar', 'American dollars'],
      CAD: ['Canadian dollars'],
      AUD: ['Australian dollars'],
      NZD: ['New Zealand dollars'],
      SGD: ['Singapore dollars'],
      HKD: ['Hong Kong dollars'],
      INR: ['rupees', 'rupee', 'Indian rupees'],
      NGN: ['naira', 'Nigerian naira'],
      JPY: ['yen'],
      ILS: ['shekels', 'shekel', 'ILS', 'Israeli shekels'],
      CHF: ['francs', 'franc', 'Swiss francs'],
      kr: ['kr', 'kronor', 'kroner', 'krona', 'krone'],
      SEK: ['Swedish kronor', 'swedish kr', 'Swedish krona'],
      NOK: ['Norwegian kroner'],
      DKK: ['Danish kroner', 'Danish krone'],
      CZK: ['koruna', 'korunas', 'Czech koruna'],
      AED: ['dirhams', 'dirham'],
      BRL: ['reais', 'Brazilian reais'],
      MXN: ['pesos', 'peso', 'Mexican pesos'],
      PLN: ['zł', 'PLN', 'zloty', 'zlotys', 'Polish zloty'],
      ZAR: ['rand', 'rands', 'South African rand'],
    })) {
      for (const name of names) {
        expect(read(`90,000 ${name}`), name).toEqual([90_000, mark, `90,000 ${name}`]);
      }
    }
    for (const [mark, ways] of Object.entries({
      HUF: ['90k forints', '90k forint', '90k Hungarian forints', 'HUF 90k'],
      RON: ['90k lei', '90k Romanian lei', '90k RON'],
      BGN: ['90k lev', '90k leva', '90k Bulgarian leva', 'BGN 90k'],
      UAH: ['₴90k', '90k hryvnia', '90k hryvnias', '90k Ukrainian hryvnia', 'UAH 90k'],
      ISK: ['90k Icelandic krona', '90k Icelandic kronur', '90k Icelandic kr', 'ISK 90k'],
      TRY: ['₺90k', '90k ₺', '90k lira', '90k liras', '90k Turkish lira'],
      INR: ['Rs 90k', 'rs. 90k', '90k rs'],
      PKR: ['90k Pakistani rupees', 'PKR 90k'],
      JPY: ['90k Japanese yen'],
      CNY: ['90k yuan', '90k Chinese yuan', '90k RMB', '90k renminbi', 'CNY 90k'],
      KRW: ['₩90k', '90k won', '90k Korean won', '90k South Korean won', 'KRW 90k'],
      TWD: ['NT$90k', '90k Taiwan dollars', '90k Taiwanese dollar', 'TWD 90k'],
      THB: ['฿90k', '90k baht', '90k Thai baht', 'THB 90k'],
      MYR: ['90k ringgit', '90k Malaysian ringgit', 'MYR 90k'],
      IDR: ['90k rupiah', '90k Indonesian rupiah', 'IDR 90k'],
      VND: ['₫90k', '90k dong', '90k Vietnamese dong', 'VND 90k'],
      AED: ['90k UAE dirhams', '90k Emirati dirhams'],
      MAD: ['90k Moroccan dirhams', '90k Moroccan dirham'],
      SAR: ['90k riyals', '90k riyal', '90k Saudi riyals', '90k SAR'],
      QAR: ['90k Qatari riyals', '90k Qatari riyal', 'QAR 90k'],
      EGP: ['90k Egyptian pounds', '90k Egyptian pound', 'EGP 90k'],
      ARS: ['90k Argentine pesos', '90k Argentinian peso', 'ARS 90k'],
      KES: ['90k Kenyan shillings', 'KES 90k'],
      GHS: ['₵90k', '90k cedis', '90k cedi', '90k Ghanaian cedis', 'GHS 90k'],
      PHP: ['₱90k', '90k Philippine pesos'],
      COP: ['90k Colombian pesos'],
      CLP: ['90k Chilean pesos', 'CLP 90k'],
      CZK: ['90k Kč'],
      CAD: ['CAD $90k', 'CAD$90k', 'CAD 90k'],
    })) {
      for (const said of ways) expect(read(said), said).toEqual([90_000, mark, said]);
    }
    // A code that's a word is none, nor is "CAD" where it's a designer's tool.
    for (const words of ['PHP developer', 'cop', 'try', 'mad']) {
      expect(read(`90k ${words}`), words).toEqual([90_000, undefined, '90k']);
    }
    for (const title of [
      ...['designer', 'drafter', 'draughtsperson', 'technician', 'operator', 'engineer'],
      ...['manager', 'modeler', 'modeller'],
    ]) {
      expect(read(`90k CAD ${title}`), title).toEqual([90_000, undefined, '90k']);
      expect(read(`$90k CAD ${title}`), title).toEqual([90_000, '$', '$90k']);
    }
    // It can be said apart.
    for (const said of [
      '90k in euros',
      '90k (EUR)',
      '€90k (EUR)',
      '80k-90k in euros',
      '90k in €',
    ]) {
      expect(read(said)?.[1], said).toBe('EUR');
      expect(read(`over ${said} or more`)?.[2], said).toBe(`over ${said} or more`);
    }
    expect(read('$90k (CAD)')).toEqual([90_000, 'CAD', '$90k (CAD)']);
    expect(read('$90k (CAD) a year')).toEqual([90_000, 'CAD', '$90k (CAD) a year']);
    expect(read('90k in Eurajoki')).toEqual([90_000, undefined, '90k']);
    // The start of a word is none: "90k eurobonds".
    expect(read('90k eurobonds')).toEqual([90_000, undefined, '90k']);
    // With a space in it, it's taken in after a word of pay. By itself its country can be a place.
    for (const [country, mark] of [
      ['US', 'USD'],
      ['AU', 'AUD'],
      ['nz', 'NZD'],
      ['HK', 'HKD'],
      ['SG', 'SGD'],
    ] as const) {
      const said = `paying ${country} $90k`;
      expect(read(said), said).toEqual([90_000, mark, said]);
      expect(read(`${country} $90k`), country).toEqual([90_000, mark, '$90k']);
      expect(read(`jobs in the ${country} $90k`), country).toEqual([90_000, mark, '$90k']);
    }
    for (const before of [
      ...['pay', 'pays', 'paid', 'salary', 'earn', 'earns', 'earning', 'over', 'above'],
      ...['at least', 'more than', 'min', 'minimum', 'salary of'],
    ]) {
      const said = `${before} US $90k`;
      expect(read(said), said).toEqual([90_000, 'USD', said]);
    }
    for (const said of ['$90k to US $95k', '$90k-US $95k', 'between $90k and US $95k']) {
      expect(read(said), said).toEqual([90_000, 'USD', said]);
    }
    expect(read('US $90k CAD')).toEqual([90_000, 'CAD', '$90k CAD']);
    expect(read('US €90k')).toEqual([90_000, 'EUR', '€90k']);
    expect(read('a bonus $90k')).toEqual([90_000, '$', '$90k']);
    // A sign that isn't here is some other currency, not none.
    for (const none of ['₡500k', '₡ 500k', 'MX$90k', '90k₡', '90k ₡']) {
      expect(read(none), none).toBeUndefined();
    }
  });

  it('is in the currency a code says, beside a sign of several', () => {
    for (const said of [
      ...['$120k CAD', 'CAD $120k', 'CAD$120k', 'C$120k', '$120k-$140k CAD', '120k to CAD $140k'],
      ...['CAD $120k to CAD $140k', '$120k to 140k CAD', '$120k CAD to $140k'],
    ]) {
      expect(read(said), said).toEqual([120_000, 'CAD', said]);
    }
    expect(read('£60k CAD')).toEqual([60_000, 'GBP', '£60k CAD']);
    expect(read('kr 600k SEK')).toEqual([600_000, 'SEK', 'kr 600k SEK']);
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
      '£60k rate',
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
      'pays me at least £60k',
      'paid £60k',
      'earns £60k',
      'earn over £60k',
      'salary range: £60k',
      'base salary of £60k',
      'basic pay £60k',
      'gross income of £60k',
      'total comp over £60k',
      'compensation £60k',
      'package of £60k',
      'wages £60k',
      'rates from £60k',
      'salary is £60k',
      'around £60k',
      'about £60k',
      'circa £60k',
      '~£60k',
      'higher than £60k',
      'greater than £60k',
      'never less than £60k',
      '£60k or above',
      '£60k or over',
      '£60k or higher',
      '£60k or up',
      '£60k and upwards',
      '£60k upwards',
      '£60k min',
      '£60k minimum',
      '£60k or more a year',
      '£60k plus per year',
      '£60k base salary',
      '£60k salary or more',
      '£60k basic',
      '£60k gross pay',
      '£60k (gross) or more',
      '£60k plus RSUs',
      '£60k and shares',
      '£60k with share options',
      '£60k package',
      '£60k OTE',
      '£60k total comp',
      '£60k compensation',
      '£60k plus bonus',
      '£60k + bonus',
      '£60k+ and equity',
      '£60k, stock, options',
      '£60k with benefits',
      '£60k plus commission',
      '£60k a year plus bonuses',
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
    for (const dash of ['-', '–', '—', '−', ' — ']) {
      const said = `£60${dash}80k`;
      expect(read(said), said).toEqual([60_000, 'GBP', said]);
    }
    // The currency can be on the top alone.
    for (const said of ['between 60 and £80k', '60-£80k', '60k to £80k', '60,000 to £80,000']) {
      expect(read(said), said).toEqual([60_000, 'GBP', said]);
    }
    expect(read('60k to $80k CAD')).toEqual([60_000, 'CAD', '60k to $80k CAD']);
    // The top's "k" is the least's too only where that's the smaller number.
    for (const [said, atLeast] of [
      ['£600 to £1k a day', 156_000],
      ['£600-£1k a week', 31_200],
      ['£1-2k a day', 260_000],
      ['£600-1.5k weekly', 31_200],
    ] as const) {
      expect(read(said), said).toEqual([atLeast, 'GBP', said]);
    }
    // What's counted after a dash is none of it.
    for (const counted of [
      ...['3 a week on site', '3 days a week', '2 years experience', '4 day week', '37 hours'],
      ...['37.5 hours a week', '10+ years', '1 year', '40hrs', '1 hour', '40 hr', '12 weeks'],
      ...[
        '1 week',
        '37 hour week',
        '10 week contract',
        '12 month contract',
        '10 year plan',
        '12 yr',
        '3 knots',
        '18 months',
        '1 month',
        '12 yrs',
        '1 yr',
        '10 days',
      ],
    ]) {
      for (const pay of ['£60k', '£60,000', '60k GBP', '£60k+', '£60 thousand']) {
        const said = `${pay} - ${counted}`;
        expect(read(said), said).toEqual([60_000, 'GBP', pay]);
      }
    }
    for (const said of ['£600 to 1 grand a day', '£600 - 1 thousand a day', '£600 - 1 k a day']) {
      expect(read(said), said).toEqual([156_000, 'GBP', said]);
    }
    expect(read('£5 - 6 an hour')).toEqual([10_400, 'GBP', '£5 - 6 an hour']);
    expect(read('£60k - 80 daysailers')).toEqual([60_000, 'GBP', '£60k - 80']);
    // Nor is "and" between two of any numbers.
    for (const said of ['level 3 and £60k', 'grad 2027 and £60k', 'between jobs, 50 and £60k']) {
      expect(read(said), said).toEqual([60_000, 'GBP', '£60k']);
    }
    for (const said of ['between €60k and 80k', 'between 60 and 80k euros']) {
      expect(read(said), said).toEqual([60_000, 'EUR', said]);
    }
  });

  it('is the least of a range with the currency on either side, or on one amount only', () => {
    const ranges = [
      ['60,000', '80,000', '', 60_000],
      ['60 000', '80 000', ' a year', 60_000],
      ['60.000', '80.000', ' p.a.', 60_000],
      ['60k', '80k', '', 60_000],
      ['60', '80k', '', 60_000],
      ['5,000', '6,000', ' a month', 60_000],
      ['1,000', '1,500', ' a week', 52_000],
      ['900', '1,000', ' a day', 234_000],
      ['50', '60', '/hour', 104_000],
    ] as const;
    const signs = [
      ['£', '', 'GBP'],
      ['', '€', 'EUR'],
      ['', ' Swedish krona', 'SEK'],
      ['CAD $', '', 'CAD'],
    ] as const;
    for (const [least, top, time, atLeast] of ranges) {
      for (const [before, after, mark] of signs) {
        const [one, other] = [`${before}${least}${after}`, `${before}${top}${after}`];
        for (const said of [
          ...[`${one} to ${other}`, `${one}-${other}`, `between ${one} and ${other}`],
          ...[`${one} to ${top}`, `between ${one} and ${top}`],
          ...[`${least} to ${other}`, `between ${least} and ${other}`],
        ]) {
          expect(read(`${said}${time}`)?.slice(0, 2), said + time).toEqual([atLeast, mark]);
        }
      }
    }
  });

  it('is no range with a level or a year before it', () => {
    for (const before of ['2027', 'grad 2031', 'purser 2', 'level 3', '24/7']) {
      for (const [pay, atLeast, mark] of [
        ['£60k', 60_000, 'GBP'],
        ['£150,000', 150_000, 'GBP'],
        ['€4,500 a month', 54_000, 'EUR'],
        ['CAD 500 a day', 130_000, 'CAD'],
        ['£5k a month', 60_000, 'GBP'],
        ['60k', 60_000, undefined],
        ['120k', 120_000, undefined],
        ['10,000 a month', 120_000, undefined],
      ] as const) {
        for (const join of [' - ', ' – ', ' ', ', ']) {
          const said = `${before}${join}${pay}`;
          expect(read(said)?.slice(0, 2), said).toEqual([atLeast, mark]);
        }
      }
      expect(read(`${before} day-rate £500`)?.slice(0, 2), before).toEqual([130_000, 'GBP']);
    }
    // A version is a word's, but the same number by itself is the least.
    for (const [said, atLeast] of [
      ...([
        ['java 17 - £60k', 60_000],
        ['java 21 – £500 a day', 130_000],
      ] as const),
      ...([
        ['java 17 — £120,000', 120_000],
        ['java 29−£45 an hour', 60_320],
      ] as const),
      ...([
        ['java 29 − £45 an hour', 93_600],
        ['java 17 -£60k', 60_000],
      ] as const),
      ...([
        ['17 - £60k', 17_000],
        ['java 30 - £60k', 30_000],
        ['java 17 to £60k', 17_000],
      ] as const),
      ...([
        ['java 15 - £20 an hour', 31_200],
        ['10 - £40k', 10_000],
      ] as const),
    ]) {
      expect(read(said)?.slice(0, 2), said).toEqual([atLeast, 'GBP']);
    }
    // After "between" it's a range whatever the number.
    for (const [said, atLeast, mark] of [
      ['between 9 and £20 an hour', 18_720, 'GBP'],
      ['between 9 and 20 dollars an hour', 18_720, '$'],
      ['between 8 and 20k PLN a month', 96_000, 'PLN'],
      ['between 2020 and 2500 euros a month', 24_240, 'EUR'],
    ] as const) {
      expect(read(said), said).toEqual([atLeast, mark, said]);
    }
    // But small numbers are, and so are ones as long as a year's.
    for (const [said, atLeast] of [
      ['5-10k PLN', 60_000],
      ['£7-60k', 84_000],
      ['€ 7-60k', 84_000],
      ['CAD 7 - 60k', 84_000],
      ['1.5-60k a month', 18_000],
      ['2000-3000 PLN a month', 24_000],
      ['£2027 - £3000 a month', 24_324],
      ['CAD2027 - 3000 a month', 24_324],
    ] as const) {
      expect(read(said)?.[0], said).toBe(atLeast);
    }
  });

  it('is a year’s, from any other time', () => {
    expect(read('€500 a day')).toEqual([130_000, 'EUR', '€500 a day']);
    expect(read('£600/day')).toEqual([156_000, 'GBP', '£600/day']);
    expect(read('$50 an hour')).toEqual([104_000, '$', '$50 an hour']);
    for (const each of [
      ...['daily', 'a day', 'per day', '/day', 'DAILY', 'each day', 'every day', '/ day', '/d'],
      ...['or more a day', 'plus per day', 'and up a day', 'per working day', 'per diem'],
      ...['a calendar day', 'each working day', 'p/day', 'p/ day', '(per day)', '(a day)'],
      ...['(day rate)', '(daily)', '(/day)', '(per day) or more'],
    ]) {
      expect(read(`£600 ${each}`), each).toEqual([156_000, 'GBP', `£600 ${each}`]);
    }
    for (const each of [' hourly', '/h', ' per hour', '/hr', 'ph', ' p/h']) {
      expect(read(`$50${each}`), each).toEqual([104_000, '$', `$50${each}`]);
    }
    for (const each of [' weekly', '/wk', '/week', '/w', ' p.w']) {
      expect(read(`$2,000${each}`), each).toEqual([104_000, '$', `$2,000${each}`]);
    }
    for (const each of [' monthly', '/mo', ' a month', '/m', ' p.m']) {
      expect(read(`£20,000${each}`), each).toEqual([240_000, 'GBP', `£20,000${each}`]);
    }
    for (const each of [' yearly', ' annually', '/yr', ' per annum', '/y', ' a year', ' p/a']) {
      expect(read(`£9,000${each}`), each).toEqual([9_000, 'GBP', `£9,000${each}`]);
    }
    for (const each of ['-a-day', '-per-day', '-daily', '(day rate)']) {
      expect(read(`£600${each}`), each).toEqual([156_000, 'GBP', `£600${each}`]);
    }
    for (const each of ['pd', 'p/d', 'p.d', 'day rate', 'PD']) {
      expect(read(`£600 ${each}`), each).toEqual([156_000, 'GBP', `£600 ${each}`]);
    }
    for (const each of ['net a day', 'gross per day', 'gross/day', 'day-rate', 'net pd']) {
      expect(read(`€400 ${each}`), each).toEqual([104_000, 'EUR', `€400 ${each}`]);
    }
    for (const each of [
      ...['salary a week', 'pay a week', 'base per week', 'rate per week', 'before tax a week'],
      ...['after tax/week', 'total comp weekly', 'basic pay pw', 'annual package a week'],
    ]) {
      expect(read(`£400 ${each}`), each).toEqual([20_800, 'GBP', `£400 ${each}`]);
    }
    for (const words of [
      'net',
      'gross',
      'net salary',
      'before tax',
      'after tax',
      'gross base pay',
    ]) {
      expect(read(`£60k ${words}`), words).toEqual([60_000, 'GBP', `£60k ${words}`]);
    }
    for (const [each, atLeast] of [
      ['ph', 1_248_000],
      ['pw', 31_200],
      ['pcm', 7_200],
      ['p/m', 7_200],
      ['pa', 600],
      ['p.a', 600],
    ] as const) {
      expect(read(`£600 ${each}`), each).toEqual([atLeast, 'GBP', `£600 ${each}`]);
    }
    // But for a "PM", which is a manager.
    expect(read('£60k PM')).toEqual([60_000, 'GBP', '£60k']);
    for (const [said, atLeast] of [
      ['day rate of £600', 156_000],
      ['day-rate of £600', 156_000],
      ['net monthly pay £13,000', 156_000],
      ['a daily rate over £600', 156_000],
      ['with an hourly rate: £50', 104_000],
      ['weekly wages £600', 31_200],
      ['weekly wage of £600', 31_200],
      ['Monthly salary of £12,000', 144_000],
      ['annual pay £9,000', 9_000],
      ['yearly salary £9,000', 9_000],
      ['rate of £600', 7_200],
    ] as const) {
      expect(read(said), said).toEqual([atLeast, 'GBP', said]);
    }
    expect(read('day rate 600')).toEqual([156_000, undefined, 'day rate 600']);
    expect(read('weekly wage 600')).toEqual([31_200, undefined, 'weekly wage 600']);
    expect(read('$50/hr')).toEqual([104_000, '$', '$50/hr']);
    expect(read('£900 per week')).toEqual([46_800, 'GBP', '£900 per week']);
    expect(read('€4000 a month')).toEqual([48_000, 'EUR', '€4000 a month']);
    // Too little for a year's, so it's a month's.
    expect(read('over €4,500')).toEqual([54_000, 'EUR', 'over €4,500']);
    expect(read('over €12,000')).toEqual([12_000, 'EUR', 'over €12,000']);
    expect(read('€500 A DAY')).toEqual([130_000, 'EUR', '€500 A DAY']);
    expect(read('£333.33 a month')).toEqual([4_000, 'GBP', '£333.33 a month']);
    expect(read('£9,000 a year')).toEqual([9_000, 'GBP', '£9,000 a year']);
    // But it isn't where another time is said, or something else it's paid for.
    for (const other of [
      ...['a fortnight', 'per fortnight', 'every two weeks', 'each 2 weeks', 'fortnightly'],
      ...['biweekly', 'bi-weekly', 'bimonthly', 'per article', 'a shift', 'a session', 'a visit'],
      ...['a piece', 'a night', 'per night'],
    ]) {
      expect(read(`£600 ${other}`), other).toBeUndefined();
      expect(read(`£60k ${other}`), other).toEqual([60_000, 'GBP', '£60k']);
    }
    expect(read('£600 a nightwatch')).toEqual([7_200, 'GBP', '£600']);
  });

  it('is a year’s whatever time is said beside it, where it’s too much for that', () => {
    const far = ['an hour away', 'an hour from Leeds', 'an hour’s drive away', 'an hour commute'];
    const other = [
      'daily commute',
      'weekly office visits',
      'monthly travel',
      'a day in the office',
    ];
    const amounts = ['£60k', '£60,000', '£60 grand', '£60000', '60k gbp', '£60k+', '£60k salary'];
    for (const said of [...amounts, '£60k or more', '£60k - £80k', '£60-80k']) {
      for (const beside of [...far, ...other]) {
        expect(read(`${said} ${beside}`)?.[0], `${said} ${beside}`).toBe(60_000);
      }
    }
    for (const [said, atLeast] of [
      ['60 000 € an hour away', 60_000],
      ['60k an hour away', 60_000],
      ['60k daily commute', 60_000],
      ['$45k a month', 45_000],
      ['CHF 100’000 monthly travel', 100_000],
      ['€12,000 a day in the office', 12_000],
      ['600 000 kr daily commute', 600_000],
      ['600k SEK monthly travel', 600_000],
      ['60k weekly commute', 60_000],
      ['£30k weekly commute', 30_000],
      ['₹1,500,000 an hour away', 1_500_000],
      ['JPY 5,000,000 daily commute', 5_000_000],
      ['₩90,000,000 weekly travel', 90_000_000],
      // What one could be paid by it.
      ['£50 an hour from Leeds', 104_000],
      ['£1,000 an hour', 2_080_000],
      ['5 000 kr an hour', 10_400_000],
      ['15 000 kr a week', 780_000],
      ['50,000 PLN a month', 600_000],
      ['¥300,000 a week', 15_600_000],
      ['£7,000 a day', 1_820_000],
      ['$15,000 a week', 780_000],
      ['£44k a month', 528_000],
      ['60 000 kr a month', 720_000],
      ['200k monthly', 2_400_000],
      ['10k a week', 520_000],
      ['3,000,000 a year', 3_000_000],
      ['₹60k monthly', 720_000],
      ['₩15,000 an hour', 31_200_000],
    ] as const) {
      expect(read(said)?.[0], said).toBe(atLeast);
    }
    // By what one of the currency is worth.
    for (const code of ['GBP', 'EUR', 'CHF', 'USD', 'CAD', 'AUD', 'NZD', 'SGD']) {
      expect(read(`${code} 60k monthly`)?.[0], code).toBe(60_000);
    }
    for (const code of ['SEK', 'PLN', 'AED', 'ZAR', 'BRL']) {
      expect(read(`${code} 60k monthly`)?.[0], code).toBe(720_000);
      expect(read(`${code} 60k daily`)?.[0], code).toBe(60_000);
    }
    for (const mark of ['₺', 'UAH', 'TWD', 'THB', 'EGP', '₱']) {
      expect(read(`${mark} 30k daily`)?.[0], mark).toBe(7_800_000);
      expect(read(`${mark} 60k daily`)?.[0], mark).toBe(60_000);
    }
    for (const code of ['ISK', 'INR', 'PKR', 'JPY', 'KES']) {
      expect(read(`${code} 60k daily`)?.[0], code).toBe(15_600_000);
      expect(read(`${code} 200k daily`)?.[0], code).toBe(200_000);
    }
    expect(read('HUF 200k daily')?.[0]).toBe(52_000_000);
    expect(read('HUF 600k daily')?.[0]).toBe(600_000);
    for (const mark of ['KRW', 'NGN', 'ARS', 'CLP', 'colombian pesos']) {
      expect(read(`${mark} 600k daily`)?.[0], mark).toBe(156_000_000);
      expect(read(`${mark} 12,000,000 daily`)?.[0], mark).toBe(12_000_000);
    }
    for (const code of ['IDR', 'VND']) {
      expect(read(`${code} 12,000,000 daily`)?.[0], code).toBe(3_120_000_000);
      expect(read(`${code} 60,000,000 daily`)?.[0], code).toBe(60_000_000);
    }
    expect(read('60000 an hour away')).toBeUndefined();
  });

  it('is read with a currency’s dot, or a dash for no pence', () => {
    for (const said of [
      ...['kr. 45.000 per month', '45.000 kr. per month', 'kr.45.000 a month'],
      ...[
        'kr 45.000,- per month',
        '45.000,- kr. per month',
        '45 000:- a month',
        'kr 45.000.-- /month',
      ],
      ...['Fr. 45’000 per month', 'SFr. 45’000.- per month', '45’000 Fr. a month'],
    ]) {
      const isSwiss = /fr/i.test(said);
      expect(read(said)?.slice(0, 2), said).toEqual(
        isSwiss ? [45_000, 'CHF'] : [540_000, said.includes('kr') ? 'kr' : undefined],
      );
    }
    for (const [name, code] of [
      ['swedish', 'SEK'],
      ['norwegian', 'NOK'],
      ['danish', 'DKK'],
      ['icelandic', 'ISK'],
    ] as const) {
      expect(read(`45.000 ${name} kr. per month`)?.slice(0, 2), name).toEqual([540_000, code]);
      expect(read(`${name} kr. 45.000 per month`)?.slice(0, 2), name).toEqual([540_000, code]);
    }
    expect(read('€60.000,- in Kiel')).toEqual([60_000, 'EUR', '€60.000,-']);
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
        'paid',
        'compensation',
        'comp of',
        'income',
        'package of',
        'wage',
        'no less than',
        'no lower than',
        'not under',
        'not below',
        '>',
      ],
    ]) {
      expect(read(`${said} 45,000`), said).toEqual([45_000, undefined, `${said} 45,000`]);
    }
    for (const after of [
      ...['+', ' or more', ' and above', ' minimum', ' min', ' plus', ' and up', ' upwards'],
      ...[' salary', ' pay', ' gross', ' OTE', ' comp', ' compensation', ' base salary'],
    ]) {
      const said = `45,000${after}`;
      expect(read(said), said).toEqual([45_000, undefined, said]);
    }
    for (const none of [
      ...['5k+ ships', '900 or more ships', '900+ ships', '45,000 paying'],
      ...['45,000+ users', '45,000 or more users'],
      'Purser 45000',
      'starting 2027',
      'salary between 2026 and 2027',
      'over 5 years',
      '24 hours',
      '£40',
      '401k',
      // Under a year's, with nothing to say it's a month's either.
      'over 4,500',
      'a 5k run',
    ]) {
      expect(read(none), none).toBeUndefined();
    }
  });

  it('is a bare number with a time, even one that could be a year', () => {
    expect(read('paying 2000 a month')).toEqual([24_000, undefined, 'paying 2000 a month']);
    expect(read('over 2000 a month')).toEqual([24_000, undefined, 'over 2000 a month']);
    expect(read('£2000')).toEqual([24_000, 'GBP', '£2000']);
    // With no word for pay it's what comes to a year's.
    for (const [said, atLeast] of [
      ['2000 a month', 24_000],
      ['500 a day', 130_000],
      ['30 an hour', 62_400],
      ['60,000 a year', 60_000],
      ['5k a month', 60_000],
    ] as const) {
      expect(read(said), said).toEqual([atLeast, undefined, said]);
    }
    for (const none of ['3 a week', '2 a month', 'over 10 a day', '40 a week', '2027 a year']) {
      expect(read(none), none).toBeUndefined();
    }
  });

  it('isn’t a count of something else, nor a company’s own money', () => {
    for (const none of [
      ...['over 700 employees', 'at least 1,000 people', 'over 10,000 users', '5k employees'],
      ...['100k+ monthly users', '100k or more users', 'over 20,000 hours', '10k active customers'],
      ...['$500 million', '£500m', '$900 bn', '£900 bonus', '£900 sign-on bonus'],
      ...['£900 sign on bonus', '£900 signing bonus', '$900 ARR', '$900 mrr', '£900 revenue'],
      ...['£900 funding', '£900 budget', '£900 equity', '£50 and 10k bonus'],
      ...['£5k joining bonus', '£5k welcome bonus', '£5k retention bonus', '£5k referral bonus'],
      ...['£15k relocation bonus', '£5k relocation', '€5,000 relocation help', '£5k moving help'],
      ...['£5k allowance', '£5k stipend', 'over £20k relocation package', '£20k moving allowance'],
      ...['£5k travel grant', '£5k training budget', '£5k learning stipend', '£5k housing budget'],
      ...['bonus of £5k', 'a joining bonus of £15k', 'allowance of £5k', 'a stipend of £5k'],
      ...['grant of £5k', 'a budget of £90k', 'funding of £90k', 'revenue of £90k'],
      ...['relocation of £5k', 'relocation package of £15k', 'bonus worth £15k'],
      ...[
        '£5k sign-on',
        '£5k sign on',
        '£5k signing',
        '£5k signing-on',
        '£5k signing on',
        '£50k in equity',
      ],
      ...[
        '£50k of stock',
        '£50k worth of shares',
        '£50k RSUs',
        '£50k in RSU',
        '£50k share options',
      ],
      ...['£50k company shares', '£5k starting bonus', '£5k performance bonus'],
      ...['£5k completion bonus', '£5k year-end bonus', '£5k year end bonus'],
      ...['£5k Christmas bonus', '£5k quarterly bonus', '£5k cash bonus'],
    ]) {
      expect(read(none), none).toBeUndefined();
    }
    // Pay can be with moving, and be a "package" or before a title.
    for (const said of [
      ...[
        'over £60k relocation help',
        '£60k moving to Kiel',
        '£60k relocation',
        '£60k grant writer',
      ],
      ...['package of £60k', 'no bonus, £60k', '£60k relocations manager', 'with a bonus and £60k'],
    ]) {
      expect(read(said)?.slice(0, 2), said).toEqual([60_000, 'GBP']);
    }
    expect(read('£5k relocations manager')?.[0]).toBe(60_000);
    // The pay's then the next one.
    expect(read('£20k performance bonus, £60k base')?.[0]).toBe(60_000);
    // Those words start a title too.
    for (const title of [
      ...['equity analyst', 'equity research jobs', 'equity researcher', 'stock trader'],
      ...['options trading', 'benefits manager', 'revenue operations', 'stock controller'],
      ...['revenue accountant', 'benefits associate', 'benefits specialist', 'revenue engineers'],
      ...['commission developer', 'benefits administrator', 'funding director', 'funding officer'],
      ...['revenue lead', 'equity partner', 'benefits consultant', 'benefits adviser'],
      ...['benefits advisor', 'budget coordinator', 'budget assistant', 'budget planner'],
      ...['in equity research', 'signing agent', 'company secretary', 'M&A cook'],
    ]) {
      expect(read(`£60k ${title}`), title).toEqual([60_000, 'GBP', '£60k']);
    }
    expect(read('£60k budget planners')).toEqual([60_000, 'GBP', '£60k']);
    expect(read('£900 revenue managerial')).toBeUndefined();
    expect(read('£5k a month relocation')?.[0]).toBe(60_000);
    for (const counted of [
      ...['employees', 'people', 'staff', 'workers', 'users', 'customers', 'clients', 'members'],
      ...['subscribers', 'followers', 'students', 'players', 'downloads', 'stars', 'hours'],
      ...['daily users', 'paying users', 'people in Kiel', 'staff at sea', 'staff and pursers'],
    ]) {
      expect(read(`over 60k ${counted}`), counted).toBeUndefined();
    }
    // What a company has can be one of each, before what it is.
    for (const one of ['employee', 'person', 'people', 'staff', 'user', 'customer', 'member']) {
      for (const said of [`10k ${one} company`, `10k-${one} company`, `10k+ ${one}-company`]) {
        expect(read(said), said).toBeUndefined();
      }
      expect(read(`60k ${one} purser`)?.[0], one).toBe(60_000);
    }
    for (const company of [
      ...['start-up', 'startup', 'business', 'firm', 'organisation', 'organization', 'team'],
      ...['app', 'platform', 'product', 'community'],
    ]) {
      expect(read(`10k user ${company}`), company).toBeUndefined();
    }
    expect(read('10k-strong team')).toBeUndefined();
    expect(read('10k star repo')).toBeUndefined();
    for (const million of ['m', ' m', ' mn', ' million', 'bn', ' billion']) {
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
      ...['£60k, max', 'max. £60k', 'max: £60k', 'maximum salary: £60k', 'under: £60k'],
      ...['no higher than £60k', 'not greater than £60k', 'never over £60k', '£60k and under'],
      ...['£60k and below', '£60k and less', '£60k or lower', 'over £60k max', 'over £60k max.'],
      ...['at the most £60k', '£60k at the most', 'not exceeding £60k', 'nothing over £60k'],
      ...['£60k p.a. max', '£60k p.a., max', '£60k max 80', '£60k max, 3 days a week'],
      ...['£60k (max)', '£60k (maximum)', '£60k (tops)', '£60k (or less)'],
    ]) {
      expect(read(said), said).toBeUndefined();
    }
    // Unless it's of the next amount, or of the days, or of the top of a range.
    for (const most of [
      ...['max 3 days a week', 'maximum 2 days on site', 'max 2-3 days in', 'max 2 – 3 days in'],
      ...['max 10% travel', 'max 10 % travel', 'max two days in', 'max an hour away'],
      ...['max a day in', 'max one day', 'max three', 'max four', 'max five', 'max half a day'],
      ...['max commute 30 min', 'max travel 10%', 'max hours 40', 'max days in 2'],
    ]) {
      expect(read(`£60k, ${most}`), most).toEqual([60_000, 'GBP', '£60k']);
      expect(read(`over £60k ${most}`), most).toEqual([60_000, 'GBP', 'over £60k']);
    }
    expect(read('£60k max onerous')).toBeUndefined();
    for (const said of ['£60k to £80k', '£60k-£80k', 'between £60k and £80k']) {
      expect(read(`${said} max`), said).toEqual([60_000, 'GBP', said]);
    }
    expect(read('min £60k p.a., max £80k')).toEqual([60_000, 'GBP', 'min £60k p.a']);
    expect(read('min £60k, max £80k')).toEqual([60_000, 'GBP', 'min £60k']);
    expect(read('£60k and under £80k')).toEqual([60_000, 'GBP', '£60k']);
    for (const next of [
      'max £80k',
      'maximum £80k',
      'and under £80k',
      'or below 80k',
      'at most £80k',
      'max. £80k',
    ]) {
      expect(read(`over £60k ${next}`), next).toEqual([60_000, 'GBP', 'over £60k']);
    }
    // Only as a word: "founder" ends in one, and "topsail" starts with one.
    expect(read('founder £60k')).toEqual([60_000, 'GBP', '£60k']);
    expect(read('£60k topsail maker')).toEqual([60_000, 'GBP', '£60k']);
    expect(read('casino paying over £60k')).toEqual([60_000, 'GBP', 'paying over £60k']);
    expect(read('no £60k')).toEqual([60_000, 'GBP', '£60k']);
  });

  it('is as much with a “max” of something else, and no least with one of its own', () => {
    for (const own of [
      ...['3 days in', 'of 3 days in', '2-3 days in', '40h a week', '40-hour week', '40hrs'],
      ...['37.5h a week', '10% travel', 'a day in', 'an hour away', 'a day at the office'],
      ...['a day on site', 'a day off', 'an hour from Leeds', 'two days', 'half an hour'],
      ...['of one day in', 'of three days in', '45min commute', '30mins away', '5 miles away'],
      ...['30-minute commute', '30km away', '10mi away', '10mile commute', '10miles away'],
      ...['commute an hour', 'travel 10%', 'hours 40', 'days in: 2'],
    ]) {
      for (const most of ['max', 'maximum', 'at most', 'at the most']) {
        expect(read(`£60k, ${most} ${own}`)?.[0], `${most} ${own}`).toBe(60_000);
      }
    }
    for (const time of ['a year', 'a month', 'a week', 'a day', 'an hour', 'per year', '']) {
      expect(read(`£60k max ${time}`), time).toBeUndefined();
      expect(read(`£60k (maximum ${time})`), time).toBeUndefined();
      expect(read(`£60k at most ${time}`), time).toBeUndefined();
    }
    for (const most of ['as much as', 'as high as']) {
      expect(read(`${most} £60k`), most).toBeUndefined();
    }
  });

  it('is told from what’s paid beside it, and from a rate’s tax', () => {
    for (const joined of [' plus', ' and', ' with', ',', ' +']) {
      expect(read(`$150k${joined} stock options`)?.[0], joined).toBe(150_000);
    }
    for (const beside of [
      ...[
        'plus car allowance',
        'plus pension',
        'plus home office budget',
        'plus a good pension',
        'plus relocation package',
      ],
      ...['plus annual bonus', 'plus wellness budget', 'plus meal stipend', 'plus bonuses'],
      ...['with travel allowance', 'and annual bonus', 'or learning budget', 'no bonus'],
      ...['not bonus', 'remote bonus', 'hybrid allowance', 'job budget', 'roles budget'],
      ...['good pension', 'good bonus', 'great bonus', 'generous allowance', 'an allowance'],
      ...['a bonus', 'incl allowance', 'includes bonus', 'including allowance', 'inc bonus'],
      ...['inclusive of bonus', 'inclusive bonus', 'ex bonus', 'exc bonus', 'excl bonus'],
      ...['excluding bonus', 'exclusive bonus', 'without bonus', 'before bonus'],
      ...['offer bonus', 'offers bonus', 'offering bonus', 'that bonus', 'has bonus'],
      ...['have bonus', 'having bonus', 'pension jobs', 'pension job', 'equity roles'],
      ...['equity role', 'revenue positions', 'revenue position'],
      ...['pension administrator', 'senior budget manager', 'grant writer', 'salary package'],
    ]) {
      expect(read(`£60k ${beside}`)?.[0], beside).toBe(60_000);
    }
    for (const part of [
      ...['stock options', 'car allowance', 'home office budget', 'guaranteed bonus'],
      ...['sign up bonuses', 'home-office allowance', 'meal stipend', 'pension', 'travel grant'],
      ...['learning and development budget', 'learning & development budget', 'L&D budget'],
      ...['relocation grant', 'moving package', 'training grant', 'learning grant'],
      ...['housing grant', 'cash bonus', 'company bonus'],
    ]) {
      expect(read(`£15k ${part}`), part).toBeUndefined();
    }
    for (const vat of [
      ...['+ VAT', '+VAT', 'plus VAT', 'ex VAT', 'exc. VAT', 'excl VAT', 'excluding VAT'],
      ...['inc VAT', 'incl. VAT', 'including VAT', 'VAT'],
    ]) {
      for (const rate of [`£500 ${vat} a day`, `£500 a day ${vat}`]) {
        expect(read(rate), rate).toEqual([130_000, 'GBP', rate]);
      }
    }
    // "Jobs" makes a title of a line of work, and not of what's beside the pay.
    for (const part of ['joining bonus', 'bonuses', 'car allowance', 'stipend']) {
      for (const jobs of ['jobs', 'roles', 'positions']) {
        expect(read(`£5k ${part} ${jobs}`), part).toBeUndefined();
      }
      expect(read(`£5k ${part} jobs over £60k`)?.[0], part).toBe(60_000);
    }
    expect(read('£60k bonus manager')?.[0]).toBe(60_000);
    // A title's own words aren't taken with it.
    for (const title of ['VAT manager', 'net developer']) {
      expect(read(`£60k ${title}`), title).toEqual([60_000, 'GBP', '£60k']);
    }
    expect(read('£500+VAT/day')?.[0]).toBe(130_000);
  });

  it('is the least where they want nothing under it, in any words', () => {
    for (const none of [
      ...['no jobs', 'no job', 'no roles', 'no positions', 'no offers', 'no work', 'nothing'],
      ...['nothing paying', 'nothing that pays', 'nothing which pays', 'not anything', 'never'],
      ...['not something', 'jobs with nothing', 'not with a salary', 'not an offer', 'cannot go'],
      ...['don’t show me jobs', 'doesn’t pay', 'I won’t take', "I won't take", 'can’t accept'],
      ...[
        'dont want to earn',
        'wont get',
        'don’t show me any jobs that pay',
        'not willing to be paid',
      ],
      ...['wouldn’t accept', 'isn’t for me', 'aren’t interested in', 'don’t want', 'not in'],
      ...['won’t consider', 'not looking for', 'won’t be', 'not interested in work that pays'],
    ]) {
      for (const under of ['under', 'below', 'less than', 'lower than']) {
        expect(read(`${none} ${under} £60k`)?.[0], `${none} ${under}`).toBe(60_000);
      }
      expect(read(`${none} over £60k`), none).toBeUndefined();
    }
    expect(read('no jobs under 60,000')?.[0]).toBe(60_000);
    for (const most of ['under', 'remote jobs under', 'not senior, under', 'no office. Under']) {
      expect(read(`${most} £60k`), most).toBeUndefined();
    }
  });

  it('is read after a “circa”, and with a rand’s sign', () => {
    for (const about of ['c', 'c.', 'c. ', 'ca. ', 'ca ', 'circa ', 'approx ', 'approx. ']) {
      expect(read(`${about}£60k`), about).toEqual([60_000, 'GBP', `${about}£60k`]);
      expect(read(`${about}€60k`), about).toEqual([60_000, 'EUR', `${about}€60k`]);
    }
    for (const about of ['approximately', 'roughly']) {
      expect(read(`pursers, ${about} £60k`)?.[2], about).toBe(`${about} £60k`);
    }
    for (const [said, atLeast, mark] of [
      ['R600k', 600_000, 'ZAR'],
      ['over R600,000', 600_000, 'ZAR'],
      ['R600k - R800k', 600_000, 'ZAR'],
      ['R$600k', 600_000, 'BRL'],
      // "R" is a language too.
      ['engineer in R 60k', 60_000, undefined],
      ['60k R', 60_000, undefined],
      ['60k R developer', 60_000, undefined],
    ] as const) {
      expect(read(said)?.slice(0, 2), said).toEqual([atLeast, mark]);
    }
    // And so is "C", but not after a word for how much.
    expect(read('engineer in C £60k')).toEqual([60_000, 'GBP', '£60k']);
    for (const more of ['more than', 'over', 'above', 'at least', 'paying', 'starting at']) {
      expect(read(`${more} c £60k`), more).toEqual([60_000, 'GBP', `${more} c £60k`]);
    }
    for (const most of [
      ...['less than', 'up to', 'under', 'below', 'max', 'maximum', 'at most', 'not exceeding'],
      ...['no more than', 'not over', 'a maximum of'],
    ]) {
      expect(read(`${most} c £60k`), most).toBeUndefined();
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
    expect(currencyFor('kr', ['EUR', 'NOK', 'SEK'])).toBe('NOK');
    expect(currencyFor('kr', ['EUR'])).toBe('SEK');
    for (const code of ['AUD', 'NZD', 'SGD', 'HKD']) {
      expect(currencyFor('$', ['EUR', code])).toBe(code);
    }
    expect(currencyFor('$', ['EUR'])).toBe('USD');
  });
});
