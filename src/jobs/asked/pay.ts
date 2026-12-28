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

/**
 * Each currency by the ways it's typed beside a number: its sign, or its name for one. "Euro" starts
 * with its code.
 */
const MARKS: Readonly<Record<string, string>> = {
  '£': 'GBP',
  pound: 'GBP',
  sterling: 'GBP',
  quid: 'GBP',
  '€': 'EUR',
  dollar: '$',
  us$: 'USD',
  'us dollar': 'USD',
  'american dollar': 'USD',
  c$: 'CAD',
  ca$: 'CAD',
  'canadian dollar': 'CAD',
  a$: 'AUD',
  au$: 'AUD',
  'australian dollar': 'AUD',
  nz$: 'NZD',
  'new zealand dollar': 'NZD',
  s$: 'SGD',
  'singapore dollar': 'SGD',
  hk$: 'HKD',
  'hong kong dollar': 'HKD',
  r$: 'BRL',
  '₹': 'INR',
  rupee: 'INR',
  '₦': 'NGN',
  naira: 'NGN',
  '¥': 'JPY',
  yen: 'JPY',
  '₪': 'ILS',
  shekel: 'ILS',
  zł: 'PLN',
  zloty: 'PLN',
  rand: 'ZAR',
  franc: 'CHF',
  koruna: 'CZK',
  dirham: 'AED',
  // "Reais", with its "s" dropped.
  reai: 'BRL',
  peso: 'MXN',
  'swedish kr': 'SEK',
  'norwegian kr': 'NOK',
  'danish kr': 'DKK',
};
/** The currencies a mark can be, where it's of several. */
const SEVERAL: Readonly<Record<string, readonly string[]>> = {
  $: ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD'],
  kr: ['SEK', 'NOK', 'DKK'],
};
const CODES =
  'gbp|eur|usd|cad|aud|nzd|sgd|hkd|inr|chf|sek|nok|dkk|pln|czk|jpy|ils|brl|mxn|zar|ngn|aed';
/** Whose it is, before a currency's name: "US dollars". */
const WHOSE =
  '(?:us|american|canadian|australian|new zealand|singapore|hong kong|british|swiss|indian|nigerian|polish|south african|swedish|norwegian|danish|czech|brazilian|mexican|israeli)';
const MARK = String.raw`(?:(?:${CODES})\s?|us|ca?|au?|nz|s|hk|r)?\$|[£€₹₦¥₪]|zł|${CODES}|(?:${WHOSE} )?(?:pounds?(?: sterling)?|euros?|dollars?|rupees?|naira|francs?|zlotys?|rands?|korunas?|dirhams?|reais|pesos?|shekels?|kr(?:on(?:or|er|a|e))?)|quid|yen`;

/** Thousands, in short or in a word. */
const K = String.raw`\s?(?:k|thousand|grand)`;
/** A whole amount, as its language writes it, and no part of a longer number: "€62,5k". */
const amount = (name: string) =>
  String.raw`(?<!\d[,.'’])(?<${name}>\d{1,3}(?:(?<${name}By>[,. '’\u00a0\u202f])\d{3}(?:\k<${name}By>\d{3})*)(?:[.,]\d{1,2})?(?!${K}(?!\p{L}))|\d+(?:[.,]\d{1,2})?)(?![,.'’]?\d|\s?%|(?<=(?<![\d,.'’])\d{1,3})\s\d{3}(?![\d%]))(?<${name}K>${K})?`;
/** The time an amount is for: "a day", "each month", "/hr", "pcm", "p.a", "daily". */
const PER = String.raw`(?:(?: (?:gross|net))?(?:\s?(?:an?|per|each|every|/)\s?(?<per>year|yr|annum|month|mo|week|wk|day|hour|hr)|\s?(?:p[/.]?|/\s?)(?<short>cm|[adhwy]|(?<=[/.]\s?)m)|\s(?<perly>daily|weekly|monthly|hourly|yearly|annually|day(?=[ -]rate))))?`;

/** Pay by its names, the time before it where it's said: "a day rate", "base salary". */
const PAID = String.raw`(?:(?:day|daily|hourly|weekly|monthly|annual|yearly|base|basic|gross|net|total)[\s-]){0,2}(?:pay(?:s|ing)?(?: me)?|paid|salary(?: range)?|salaries|earn(?:s|ing)?|rates?|wages?|comp(?:ensation)?|package|income)`;
/** What says an amount is the least, before it. */
const AT_LEAST =
  'min(?:imum)?|at least|between|over|above|(?:more|higher|greater) than|(?:no|not|nothing|never) (?:(?:less|lower) than|under|below)';
/** "Paying at least", "with a salary over", "no less than": what goes before an amount. */
const MORE = String.raw`(?<more>(?:with )?(?:an? )?(?:(?:${PAID}|${AT_LEAST}|starting|from|of|at|is|around|about|circa)[.:]?\s+|[>≥~]=?\s*)*)`;
/** What's paid beside it. */
const EXTRAS = '(?:bonus(?:es)?|equity|stock|options|benefits|commission)';
/** What says so after it: "£60k or more". */
const OR_MORE = String.raw`(?: (?:plus(?! ${EXTRAS})|min(?:imum)?|(?:or|and) (?:more|above|over|higher|up(?:wards)?)|upwards))?`;
const JOIN = String.raw`\s?(?:-|–|(?:up )?to|(?<=(?<!\p{L})between\s(?:[^,;]|,(?=\d{3})){1,30})and)\s?`;
/**
 * A year or a level before pay is no least of a range: "2027 - £60k", "engineer 2 - £500 a day". But
 * "5-10k" is one, so a level is a digit with a currency or 20 and more after it.
 */
const APART = String.raw`(?!(?<=(?<!(?:\p{Sc}|${CODES})\s?|[\d.,'’])(?:20[23]\d|\d(?=${JOIN}(?:(?:${MARK})\s?|(?!1?\d(?!\d|[,. ]\d{3})))\d)))${JOIN})`;
/**
 * The top of a range, which says nothing of the least: "£60k to £80k". "And" joins two only after
 * "between", so "level 3 and £60k" is no range.
 */
const TO = String.raw`(?:${APART}(?:\s?(?<leastMark>${MARK}))?\+?${JOIN}(?<topMark>${MARK})?\s?${amount('top')})?`;

/**
 * Pay in a sentence: what's before it, the amount's currency on either side, and the time. It's to be
 * looked for as whole words, and isn't there with a currency's sign that has no name here.
 */
export const PAY = String.raw`(?<!\p{Sc}\s?)${MORE}(?<before>${MARK})?\s?(?!401k|(?:\d|20[23]\d)\s(?:(?:${MARK})\s?\d|day[ -]rate))${amount('least')}\+?${TO}(?:\s?(?<after>${MARK}))?\+?${OR_MORE}${PER}(?!\s?\p{Sc})(?:[ -](?:annual|base|basic|gross|net|salary|pay|rate|package|ote|(?:total )?comp(?:ensation)?|(?:before|after) tax))*${OR_MORE}(?:(?: plus| and| with|,| ?\+) ${EXTRAS})*`;

/** Of what goes before an amount, what means pay, and what only says it's the least of something. */
const MEANS_PAY = new RegExp(PAID, 'i');
const IS_LEAST = new RegExp(`${AT_LEAST}|[>≥]`, 'i');
/** What says an amount is the most they'd take, before it and after it. */
const MOST_BEFORE =
  /(?:(?<!\p{L})(?:under|below|(?:less|lower) than|at (?:the )?most|up to|max(?:imum)?|capped(?: at)?|not exceeding)[.:]?|[<≤]=?)\s*$/iu;
const MOST_AFTER =
  /^[.,]*\s*(?:max(?:imum)?(?!\s\d{1,2}\s\p{L})|tops|at (?:the )?most|(?:or|and) (?:less|under|below|lower)(?!\s*[\p{Sc}\d]))(?!\p{L})/iu;
/** The most of the next amount: "min £60k, max £80k". */
const MOST_NEXT = /^[.,]*\s*(?:max(?:imum)?|at (?:the )?most)[.:]?\s*[\p{Sc}\d]/iu;
/** "No more than", "not over", "nothing above". */
const NOT = /(?<!\p{L})(?:no|not|nothing|never)\s*$/iu;
/**
 * What a number that isn't pay counts: "over 10,000 users". "Staff" and "people" start a title too,
 * as in "150k staff engineer".
 */
const COUNTED =
  /^\s*(?:active |paying )?(?:employees|workers|users|customers|clients|members|subscribers|followers|students|players|downloads|stars|hours|(?:people|staff)(?!\s+(?!(?:in|at|and|or|who|that|which|with|working|on|for|across|to|worldwide|globally)(?!\p{L}))\p{L}))(?!\p{L})/iu;
/** What makes one a company's money, or only a part of the pay: "$5 million", "a £5k joining bonus". */
const OTHER_MONEY = new RegExp(
  String.raw`^\s?(?:(?:m|mn|million|bn|billion)|(?:(?:sign(?:ing|[- ]on)|joining|welcome|retention|referral|relocation) )?${EXTRAS}|allowance|stipend|(?:relocation|moving|travel|training|learning|housing) (?:allowance|stipend|grant|budget|package)|[am]rr|revenue|funding|budget)(?!\p{L})`,
  'iu',
);

const OTHER_BEFORE =
  /(?<!\p{L})(?:bonus|allowance|stipend|grant|budget|funding|revenue|relocation(?: package)?) (?:of|worth) $/iu;
/** Only a small amount is for moving: "£5k relocation", but not "£60k relocation help". */
const TO_MOVE = /^\s?(?:relocation|moving)(?!\p{L})/iu;

/** The times that aren't a year, by the letter or two their names start with. */
const SPANS: readonly (readonly [RegExp, Pay['per']])[] = [
  [/^(?:mo|m$|cm$)/, 'month'],
  [/^w/, 'week'],
  [/^d/, 'day'],
  [/^h/, 'hour'],
];
/** The time in the words before an amount: "a day rate of £500". */
const RATE = /(?<!\p{L})(?:day|daily|hourly|weekly|monthly|annual|yearly)(?!\p{L})/iu;

const STARTS_WITH_CODE = new RegExp(`^(?:${CODES})`, 'i');
/** A currency by its mark: a code, or "$" or "kr" for one of several. */
function currencyOf(mark: string): string {
  // A code before a "$" says whose it is: "CAD $120k".
  const code = STARTS_WITH_CODE.exec(mark)?.[0];
  if (code !== undefined) return code.toUpperCase();
  // "Swiss francs" are francs, but "Canadian dollars" aren't any dollars.
  const said = mark.toLowerCase().replace(/s$|(?<=kr)on(?:or|er|a|e)$/u, '');
  return MARKS[said] ?? MARKS[said.split(' ').at(-1) ?? ''] ?? said;
}

/** Under this it's a month's pay where nothing says for how long: "over €4,500". */
const LEAST_A_YEAR = 10_000;
/** Under this it's no pay at all: "over £5". */
const LEAST = 500;

/** The pay a `PAY` match says, or nothing where it's some other number. */
export function payAsked(found: RegExpExecArray): PayAsked | undefined {
  const {
    more = '',
    before,
    least = '',
    leastK,
    top = '',
    topK,
    leastMark,
    topMark,
    after,
    ...times
  } = found.groups ?? {};
  const per = (
    times['per'] ??
    times['short'] ??
    times['perly'] ??
    RATE.exec(more)?.[0]
  )?.toLowerCase();
  const start = found.input.slice(0, found.index);
  const end = found.input.slice(found.index + found[0].length);
  const isLeast = IS_LEAST.test(more);
  // After a range it's of the top: "£60k to £80k max".
  const isMostAfter = top === '' && MOST_AFTER.test(end) && !(isLeast && MOST_NEXT.test(end));
  const isMost = MOST_BEFORE.test(start) || (NOT.test(start) && isLeast) || isMostAfter;
  if (isMost || OTHER_MONEY.test(end) || OTHER_BEFORE.test(start + more)) return undefined;

  const typed = numberOf(least);
  if (Number.isNaN(typed)) return undefined;
  // "60-80k" is sixty thousand too, but "£600 to £1k" is six hundred.
  const isThousands = leastK !== undefined || (topK !== undefined && typed < numberOf(top));
  const min = typed * (isThousands ? 1_000 : 1);
  // Any of a range's currencies will do, but one of several says less: "$120k CAD" is Canada's.
  const marks = [before, leastMark, topMark, after]
    .filter((said) => said !== undefined)
    .map(currencyOf);
  const mark = marks.find((said) => SEVERAL[said] === undefined) ?? marks[0];
  const span =
    per === undefined
      ? min < LEAST_A_YEAR
        ? 'month'
        : 'year'
      : (SPANS.find(([names]) => names.test(per))?.[1] ?? 'year');
  const atLeast = Math.round(yearly({ min, per: span } as Pay));
  if (per === undefined) {
    const isYear = mark === undefined && /^20\d\d$/.test(least);
    const isToMove = min < LEAST_A_YEAR && TO_MOVE.test(end);
    if (min < LEAST || isYear || isToMove) return undefined;
  }
  if (mark === undefined && !MEANS_PAY.test(more)) {
    // With nothing else to say it's pay: "60k", "over 5k", "over 60,000" or "500 a day", but not "a
    // 5k run", "over 700" nor "3 a week".
    const signs = [isThousands, isLeast, min >= LEAST_A_YEAR].filter(Boolean).length;
    const isLikely = per === undefined ? signs > 1 : atLeast >= LEAST_A_YEAR;
    if (!isLikely || COUNTED.test(end)) return undefined;
  }
  return { atLeast, mark };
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
