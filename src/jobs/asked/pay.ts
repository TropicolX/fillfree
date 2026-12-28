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
  /** A currency's code, "$" for one of the dollars, or none. */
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
  '₹': 'INR',
  rupees: 'INR',
  zł: 'PLN',
};
const CODES = 'gbp|eur|usd|cad|aud|nzd|sgd|inr|chf|sek|nok|dkk|pln|czk|jpy|ils|brl|mxn|zar|ngn|aed';
const MARK = `(?:us|ca?|au?|nz|s)?\\$|£|€|₹|zł|${CODES}|pounds?|quid|euros?|dollars?|rupees`;

const AMOUNT = String.raw`(\d{1,3}(?:[,. ]\d{3})+|\d+(?:\.\d+)?)(\s?(?:k|thousand|grand))?`;
const PER = String.raw`(?:\s?(?:an?|per|/)\s?(year|yr|annum|month|week|day|hour|hr))?`;
/** "Paying at least", "with a salary over": what goes before an amount. */
const MORE = String.raw`(?:with )?(?:an? )?(?:(?:pay(?:s|ing)?|salary|salaries|earning|min(?:imum)?|at least|between|over|above|more than|starting|from|of|at)\s+|[>≥]=?\s*)*`;
/** The top of a range, which says nothing of the least: "£60k to £80k". */
const TO = String.raw`(?:\s?(?:-|–|to|and)\s?(?:${MARK})?\s?${AMOUNT})?`;

/**
 * Pay in a sentence: what's before it, the amount's currency on either side, and the time. It's to be
 * looked for as whole words.
 */
export const PAY = String.raw`(${MORE})(${MARK})?\s?(?!401k)${AMOUNT}\+?${TO}(?:\s?(${MARK}))?\+?${PER}(?: (?:salary|pay|pa|plus|or more|or above))*`;

/** Of what goes before an amount, what says it's pay by itself. */
const SAYS_PAY = /pa(?:y|id)|salar|earn|min|at least|between|over|above|more than|[>≥]/i;
/** Before an amount that's the most they'd take. */
const LESS = /(?:under|below|less than|up to|max(?:imum)?(?: of)?|<)\s*$/i;

const SPANS: Readonly<Record<string, Pay['per']>> = {
  month: 'month',
  week: 'week',
  day: 'day',
  hour: 'hour',
  hr: 'hour',
};

/** Under this it's a month's pay where nothing says for how long: "over €4,500". */
const LEAST_A_YEAR = 10_000;
/** Under this it's no pay at all: "over 5 years". */
const LEAST = 500;

/** The pay a `PAY` match says, or nothing where it's some other number. */
export function payAsked(found: RegExpExecArray): PayAsked | undefined {
  const [, more = '', before, amount = '', scale, , topScale, after, per = ''] = found;
  if (LESS.test(found.input.slice(0, found.index))) return undefined;
  const mark = before ?? after;
  // "60-80k" is sixty thousand too.
  const isThousands = scale !== undefined || topScale !== undefined;
  // A number with no sign and no "k" is pay only where it's said to be: not "starting 2027".
  const isBare = mark === undefined && !isThousands;
  if (isBare && (!SAYS_PAY.test(more) || /^(?:19|20)\d\d$/.test(amount))) return undefined;
  const min = numberOf(amount) * (isThousands ? 1_000 : 1);
  if (per === '' && min < LEAST) return undefined;
  const span = SPANS[per.toLowerCase()] ?? (per === '' && min < LEAST_A_YEAR ? 'month' : 'year');
  const atLeast = Math.round(yearly({ min, per: span } as Pay));
  const said = mark?.toLowerCase();
  return { atLeast, mark: said && (MARKS[said] ?? said.toUpperCase()) };
}

const DOLLARS = new Set(['USD', 'CAD', 'AUD', 'NZD', 'SGD']);

/**
 * The currency pay is asked for in: as it's marked, or else the commonest that the jobs asked for are
 * paid in, of the dollars where it's only "$".
 */
export function currencyFor(mark: string | undefined, among: readonly string[]): string {
  if (mark !== undefined && mark !== '$') return mark;
  const [commonest] = mark === '$' ? among.filter((code) => DOLLARS.has(code)) : among;
  return commonest ?? 'USD';
}
