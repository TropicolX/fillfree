import { numberOf } from '../../writing/figures';
import type { Pay } from '../facts';
import { yearly } from '../search';

/*
 * The pay a sentence asks for (SPEC 4.3b): "over £60k", "at least $120,000", "€500 a day". The
 * filter holds the least they'd take, so "under £60k" isn't read.
 */

/** Pay as a sentence has it: a sign can be of several currencies, and there may be none. */
export interface PayAsked {
  atLeast: number;
  /** A currency's code, "$" or "kr" for one of several, or none. */
  mark: string | undefined;
}

/** Each currency by the ways it's typed beside a number: its sign, or its name. */
const MARKS: Readonly<Record<string, string>> = {
  '£': 'GBP',
  pound: 'GBP',
  pounds: 'GBP',
  quid: 'GBP',
  '€': 'EUR',
  euro: 'EUR',
  euros: 'EUR',
  dollar: '$',
  dollars: '$',
  us$: 'USD',
  c$: 'CAD',
  ca$: 'CAD',
  a$: 'AUD',
  au$: 'AUD',
  nz$: 'NZD',
  s$: 'SGD',
  hk$: 'HKD',
  r$: 'BRL',
  '₹': 'INR',
  rupees: 'INR',
  '₦': 'NGN',
  naira: 'NGN',
  '¥': 'JPY',
  yen: 'JPY',
  '₪': 'ILS',
  zł: 'PLN',
  francs: 'CHF',
  kr: 'kr',
  kronor: 'kr',
  kroner: 'kr',
};
/** The currencies a mark can be, where it's of several. */
const SEVERAL: Readonly<Record<string, readonly string[]>> = {
  $: ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD'],
  kr: ['SEK', 'NOK', 'DKK'],
};
const CODES =
  'gbp|eur|usd|cad|aud|nzd|sgd|hkd|inr|chf|sek|nok|dkk|pln|czk|jpy|ils|brl|mxn|zar|ngn|aed';
const MARK = String.raw`(?:us|ca?|au?|nz|s|hk|r)?\$|[£€₹₦¥₪]|zł|${CODES}|pounds?|quid|euros?|dollars?|rupees|naira|yen|francs|kr(?:on[eo]r)?`;
/** A code before a "$" says whose it is: "CAD $120k". */
const CODE = String.raw`(?:(?<code>${CODES})\s?(?=\$))?`;

/** A whole amount, as its language writes it, and no part of a longer number: "€62,5k". */
const amount = (name: string) =>
  String.raw`(?<!\d[,.'’])(?<${name}>\d{1,3}(?:[,. '’\u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![,.'’]?\d|\s\d{3}(?!\d))(?<${name}K>\s?(?:k|thousand|grand))?`;
const PER = String.raw`(?:\s?(?:an?|per|/)\s?(?<per>year|yr|annum|month|mo|week|wk|day|hour|hr|h)|\s(?<perly>daily|weekly|monthly|hourly|yearly|annually))?`;
/** "Paying at least", "with a salary over", "no less than": what goes before an amount. */
const MORE = String.raw`(?<more>(?:with )?(?:an? )?(?:(?:pay(?:s|ing)?|salary|salaries|earning|min(?:imum)?|at least|between|over|above|more than|(?:no|not|nothing) (?:(?:less|lower) than|under|below)|starting|from|of|at)[.:]?\s+|[>≥]=?\s*)*)`;
/** The top of a range, which says nothing of the least: "£60k to £80k". */
const TO = String.raw`(?:\s?(?:-|–|(?:up )?to|and)\s?(?:${MARK})?\s?${amount('top')})?`;

/**
 * Pay in a sentence: what's before it, the amount's currency on either side, and the time. It's to be
 * looked for as whole words, and isn't there with a currency's sign that has no name here.
 */
export const PAY = String.raw`(?<!\p{Sc}\s?)${MORE}${CODE}(?<before>${MARK})?\s?(?!401k)${amount('least')}\+?${TO}(?:\s?(?<after>${MARK}))?\+?${PER}(?!\s?\p{Sc})(?: (?:annual|salary|pay|pa|plus|or more|or above))*`;

/** Of what goes before an amount, what means pay, and what only says it's the least of something. */
const MEANS_PAY = /pay|salar|earn/i;
const IS_LEAST = /min|at least|between|over|above|more than|less|lower|under|below|[>≥]/i;
/** What says an amount is the most they'd take, before it and after it. */
const MOST_BEFORE =
  /(?:(?<!\p{L})(?:under|below|(?:less|lower) than|at (?:the )?most|up to|max(?:imum)?|capped(?: at)?|not exceeding)[.:]?|[<≤]=?)\s*$/iu;
const MOST_AFTER =
  /^\s*(?:max(?:imum)?|tops|at (?:the )?most|or (?:less|under|below|lower))(?!\p{L})/iu;
/** "No more than", "not over", "nothing above". */
const NOT = /(?<!\p{L})(?:no|not|nothing)\s*$/iu;
/**
 * What a number that isn't pay counts: "over 10,000 users". "Staff" and "people" start a title too,
 * as in "150k staff engineer".
 */
const COUNTED =
  /^\s*(?:active |paying )?(?:employees|workers|users|customers|clients|members|subscribers|followers|students|players|downloads|stars|hours|(?:people|staff)(?!\s+(?!(?:in|at|and|or|who|that|which|with|working|on|for|across|to|worldwide|globally)(?!\p{L}))\p{L}))(?!\p{L})/iu;
/** What makes one a company's money: "$5 million". */
const MILLIONS = /^\s?(?:m|mn|million|bn|billion)(?!\p{L})/iu;

const SPANS: Readonly<Record<string, Pay['per']>> = {
  month: 'month',
  mo: 'month',
  monthly: 'month',
  week: 'week',
  wk: 'week',
  weekly: 'week',
  day: 'day',
  daily: 'day',
  hour: 'hour',
  hr: 'hour',
  h: 'hour',
  hourly: 'hour',
};

/** Under this it's a month's pay where nothing says for how long: "over €4,500". */
const LEAST_A_YEAR = 10_000;
/** Under this it's no pay at all: "over £5". */
const LEAST = 500;

/** The pay a `PAY` match says, or nothing where it's some other number. */
export function payAsked(found: RegExpExecArray): PayAsked | undefined {
  const {
    more = '',
    code,
    before,
    least = '',
    leastK,
    top = '',
    topK,
    after,
    ...times
  } = found.groups ?? {};
  const per = (times['per'] ?? times['perly'])?.toLowerCase();
  const start = found.input.slice(0, found.index);
  const end = found.input.slice(found.index + found[0].length);
  const isMost = MOST_BEFORE.test(start) || (NOT.test(start) && IS_LEAST.test(more));
  if (isMost || MOST_AFTER.test(end) || MILLIONS.test(end)) return undefined;

  const typed = numberOf(least);
  if (Number.isNaN(typed)) return undefined;
  // "60-80k" is sixty thousand too, but "£600 to £1k" is six hundred.
  const isThousands = leastK !== undefined || (topK !== undefined && typed < numberOf(top));
  const min = typed * (isThousands ? 1_000 : 1);
  // "$120k CAD" is Canada's.
  const mark = code ?? (before === '$' ? (after ?? before) : (before ?? after));
  if (mark === undefined && !MEANS_PAY.test(more)) {
    // With nothing else to say it's pay: "60k", or "over 60,000", but not "over 700" nor a year.
    const isLikely = isThousands || (IS_LEAST.test(more) && min >= LEAST_A_YEAR);
    if (!(isLikely || (per !== undefined && IS_LEAST.test(more))) || COUNTED.test(end)) {
      return undefined;
    }
  }
  if (per === undefined) {
    const isYear = mark === undefined && /^20\d\d$/.test(least);
    if (min < LEAST || isYear) return undefined;
  }
  const span = per === undefined ? (min < LEAST_A_YEAR ? 'month' : 'year') : (SPANS[per] ?? 'year');
  const said = mark?.toLowerCase();
  return {
    atLeast: Math.round(yearly({ min, per: span } as Pay)),
    mark: said && (MARKS[said] ?? said.toUpperCase()),
  };
}

/**
 * The currency pay is asked for in: as it's marked, or else the commonest that the jobs asked for are
 * paid in, of those the mark can be: the dollars for "$".
 */
export function currencyFor(mark: string | undefined, among: readonly string[]): string {
  const several = SEVERAL[mark ?? ''];
  if (mark !== undefined && several === undefined) return mark;
  const commonest = among.find((code) => several === undefined || several.includes(code));
  return commonest ?? several?.[0] ?? 'USD';
}
