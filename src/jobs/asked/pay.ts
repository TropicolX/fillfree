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
 * Each currency by the ways it's typed beside a number, but for its code: its signs, and its name with
 * its country or without. "$" and "kr" are of several.
 */
const CURRENCIES: Readonly<Record<string, string>> = {
  $: String.raw`\$|dollars?`,
  kr: String.raw`kr(?:\.|on(?:or|er|a|e))?`,
  GBP: '£|(?:british )?pounds?(?: sterling)?|quid',
  EUR: '€|euros?',
  USD: String.raw`us\$|(?:us|american) dollars?`,
  CAD: String.raw`ca?\$|canadian dollars?`,
  AUD: String.raw`au?\$|australian dollars?`,
  NZD: String.raw`nz\$|new zealand dollars?`,
  SGD: String.raw`sg?\$|singapore dollars?`,
  HKD: String.raw`hk\$|hong kong dollars?`,
  SEK: String.raw`swedish kr(?:\.|on(?:or|a))?`,
  NOK: String.raw`norwegian kr(?:\.|on(?:er|e))?`,
  DKK: String.raw`danish kr(?:\.|on(?:er|e))?`,
  CHF: String.raw`(?:swiss )?francs?|s?fr\.`,
  PLN: 'zł|(?:polish )?zlotys?',
  CZK: 'kč|(?:czech )?korunas?',
  HUF: '(?:hungarian )?forints?',
  RON: '(?:romanian )?lei',
  BGN: '(?:bulgarian )?leva?',
  UAH: '₴|(?:ukrainian )?hryvnias?',
  ISK: String.raw`icelandic kr(?:\.|on(?:ur|a))?`,
  TRY: '₺|(?:turkish )?liras?',
  INR: String.raw`₹|(?:indian )?rupees?|rs\.?`,
  PKR: 'pakistani rupees?',
  JPY: '¥|(?:japanese )?yen',
  CNY: '(?:chinese )?yuan|rmb|renminbi',
  KRW: '₩|(?:(?:south )?korean )?won',
  TWD: String.raw`nt\$|taiwan(?:ese)? dollars?`,
  THB: '฿|(?:thai )?baht',
  MYR: '(?:malaysian )?ringgit',
  IDR: '(?:indonesian )?rupiah',
  VND: '₫|(?:vietnamese )?dong',
  ILS: '₪|(?:israeli )?shekels?',
  AED: '(?:uae |emirati )?dirhams?',
  MAD: 'moroccan dirhams?',
  SAR: '(?:saudi )?riyals?',
  QAR: 'qatari riyals?',
  EGP: 'egyptian pounds?',
  // Its sign is a letter, and a language's name: "engineer in R 60k".
  ZAR: String.raw`r(?=\d|(?<=^r)$)|(?:south african )?rands?`,
  NGN: '₦|(?:nigerian )?naira',
  KES: 'kenyan shillings?',
  GHS: '₵|(?:ghanaian )?cedis?',
  BRL: String.raw`r\$|(?:brazilian )?reais`,
  MXN: '(?:mexican )?pesos?',
  ARS: 'argentin(?:e|ian) pesos?',
  PHP: '₱|philippine pesos?',
  COP: 'colombian pesos?',
  CLP: 'chilean pesos?',
};
/** The currencies a mark can be, where it's of several. */
const SEVERAL: Readonly<Record<string, readonly string[]>> = {
  $: ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD'],
  kr: ['SEK', 'NOK', 'DKK'],
};
/** A code that's a word too: "60k PHP developer", "60k won". */
const A_WORD = /^(?:PHP|COP|TRY|MAD)$/;
/** "CAD" is a designer's tool too: "$80k CAD designer". */
const NOT_A_TOOL = String.raw`(?!\s(?:design|draft|draught|technician|operator|engineer|manager|modell?er))`;
/** Each with its code, which can be before a "$" too: "CAD $120k". "$" and "kr" have none. */
const MARKS = Object.entries(CURRENCIES).map(
  ([code, ways]) =>
    [
      code,
      code in SEVERAL || A_WORD.test(code)
        ? ways
        : String.raw`${code}${code === 'CAD' ? NOT_A_TOOL : ''}(?:\s?\$)?|${ways}`,
    ] as const,
);
/**
 * A country's dollar with a space in it: "paying US $120k". Without such a word before it the country
 * can be a place, "jobs in the US $120k", so it isn't taken in, but it still says which dollar. The
 * top of a range has its own.
 */
const COUNTRY = '(?:us|au|nz|hk|sg)';
const SPACED = String.raw`(?<=(?:pay(?:s|ing)?|paid|salary|earn(?:s|ing)?|over|above|least|than|min(?:imum)?|of)\s)${COUNTRY}\s\$`;
const COUNTRY_BEFORE = new RegExp(String.raw`(?<!\p{L})(${COUNTRY})\s$`, 'iu');
const MARK = [...MARKS.map(([, ways]) => ways), SPACED].join('|');

/** Thousands, in short or in a word. */
const K = String.raw`\s?(?:k|thousand|grand)`;
/** A whole amount, as its language writes it, and no part of a longer number: "€62,5k", "kr 450,-". */
const amount = (name: string) =>
  String.raw`(?<!\d[,.'’])(?<${name}>\d{1,3}(?:(?<${name}By>[,. '’\u00a0\u202f])\d{3}(?:\k<${name}By>\d{3})*)(?:[.,]\d{1,2})?(?!${K}(?!\p{L}))|\d+(?:[.,]\d{1,2})?)(?![,.'’]?\d|\s?%|(?<=(?<![\d,.'’])\d{1,3})\s\d{3}(?![\d%]))(?<${name}K>${K})?(?:[,.:][-–—]{1,2})?`;
/** What a title goes on with after a word for money: "£60k equity analyst", "£60k VAT manager". */
const TITLE =
  '(?:analyst|research(?:er)?|trad(?:er|ing)|manager|operations|controller|accountant|associate|specialist|engineer|developer|administrator|director|officer|lead|partner|consultant|advis[eo]r|coordinator|assistant|planner|jobs?|roles?|positions?)';
/** What kind of pay it is, after an amount: "gross", "base salary", "before tax", "+ VAT". */
const WITH_IT = String.raw`(?:(?: \(?|-)(?:annual|base|basic|gross|net(?! ${TITLE})|salary|pay|rate|package|ote|(?:total )?comp(?:ensation)?|(?:before|after) tax)|\s?(?:(?:\+|plus|(?:ex|in)c?(?:l(?:uding)?)?\.?)\s?)?vat(?! ${TITLE}))*`;
/** The time an amount is for: "a day", "(per month)", "-an-hour", "/hr", "pcm", "p.a", "daily". */
const PER = String.raw`(?:(?:\s?\(?|-)(?:an?|per|each|every|p?/)[\s-]?(?:(?:working|calendar) )?(?<per>year|yr|annum|month|mo|week|wk|day|diem|hour|hr)|\s?(?:p[/.]?|/\s?)(?<short>cm|[adhwy]|(?<=[/.]\s?)m)|(?:\s?\(|[\s-])(?<perly>daily|weekly|monthly|hourly|yearly|annually|day(?=[ -]rate)))?`;

/** Pay by its names, the time before it where it's said: "a day rate", "base salary". */
const PAID = String.raw`(?:(?:day|daily|hourly|weekly|monthly|annual|yearly|base|basic|gross|net|total)[\s-]){0,2}(?:pay(?:s|ing)?(?: me)?|paid|salary(?: range)?|salaries|earn(?:s|ing)?|rates?|wages?|comp(?:ensation)?|package|income)`;
/** What says an amount is the least, before it. */
const AT_LEAST =
  'min(?:imum)?|at least|between|over|above|(?:more|higher|greater) than|(?:no|not|nothing|never) (?:(?:less|lower) than|under|below)';
/** "Paying at least", "with a salary over", "no less than": what goes before an amount. */
const MORE = String.raw`(?<more>(?:with )?(?:an? )?(?:(?:${PAID}|${AT_LEAST}|starting|from|of|at|is|around|about|circa|approx(?:imately)?|roughly)[.:]?\s+|[>≥~]=?\s*|(?:ca?\.\s?|ca\s|c|(?<=(?<!\p{L})(?:than|to|under|below|over|above|of|at|most|least|max|maximum|paying|exceeding)\s)c\s)(?=[£€]))*)`;
/** What's paid beside it. */
const EXTRAS =
  '(?:bonus(?:es)?|equity|stock(?: options)?|(?:share )?options|shares|rsus?|benefits|commission)';
/** What says so after it: "£60k or more". */
const SAID_AFTER = String.raw`(?:plus(?! (?:${EXTRAS}|(?:\p{L}[\p{L}-]* ){0,2}(?:bonus(?:es)?|allowance|stipend|budget|pension|package)))|min(?:imum)?|(?:or|and) (?:more|above|over|higher|up(?:wards)?)|upwards)`;
const OR_MORE = `(?: ${SAID_AFTER})?`;
/** A dash of any kind, "to", or "and" after "between". */
const JOIN = String.raw`\s?(?:[-–—−]|(?:up )?to|(?<=(?<!\p{L})between\s(?:[^,;]|,(?=\d{3})){1,30})and)\s?`;
/**
 * A year or a level before pay is no least of a range: "2027 - £60k", "engineer 2 - £500 a day". But
 * "5-10k" is one, so a level is a digit with a currency or 20 and more after it. A version is a word's
 * too: "java 17 - £60k".
 */
const APART = String.raw`(?!(?<=(?<!(?:\p{Sc}|${MARK}|between)\s?|[\d.,'’])(?:20[23]\d|(?<=\p{L}\s)[12]\d(?=\s[-–—−]\s?(?:${MARK})\s?(?:[4-9]\d|\d{3}))|\d(?=${JOIN}(?:(?:${MARK})\s?|(?!1?\d(?!\d|[,. ]\d{3})))\d)))${JOIN})`;
/** What's counted after a dash is no top of a range: "£60k - 3 a week on site", "£60k - 37 hours". */
const NO_TOP = String.raw`(?!(?<=(?:\d${K}|\d{2})\+?)(?:\s?(?:${MARK}))?${JOIN}(?:\d\s(?!(?:k|thousand|grand)(?!\p{L}))\p{L}|\d{1,2}(?:[.,]\d)?\+?\s(?:days?|hours?|hrs?|weeks?|months?|years?|yrs?)(?!\p{L})))`;
/**
 * The top of a range, which says nothing of the least: "£60k to £80k". "And" joins two only after
 * "between", so "level 3 and £60k" is no range.
 */
const TO = String.raw`(?:${APART}${NO_TOP}(?:\s?(?<leastMark>${MARK}))?\+?${JOIN}(?<topMark>${MARK}|${COUNTRY}\s\$)?\s?${amount('top')})?`;

/**
 * Pay in a sentence: what's before it, the amount's currency on either side, and the time. It's to be
 * looked for as whole words, and isn't there with a currency's sign that has no name here.
 */
export const PAY = String.raw`(?<!\p{Sc}\s?)${MORE}(?<before>${MARK})?\s?(?!401k|(?:\d|20[23]\d)\s(?:(?:${MARK})\s?\d|day[ -]rate))${amount('least')}\+?${TO}(?:\s?(?:in |\()?(?<after>${MARK})\)?)?\+?${OR_MORE}${WITH_IT}${PER}(?!\s?\p{Sc})${WITH_IT}\)?${OR_MORE}(?:(?: plus| and| with|,| ?\+) ${EXTRAS})*`;

/** Of what goes before an amount, what means pay, and what only says it's the least of something. */
const MEANS_PAY = new RegExp(PAID, 'i');
const IS_LEAST = new RegExp(`${AT_LEAST}|[>≥]`, 'i');
const LEAST_AFTER = new RegExp(String.raw`\d\+| ${SAID_AFTER}(?!\p{L})`, 'iu');
const PAY_AFTER = /[ -](?:salary|pay|gross|ote|comp(?:ensation)?)(?!\p{L})/iu;
/**
 * What a "max" after pay is of, where it isn't the pay: "max 2 days in", "max of 3 days", "max 40h a
 * week", "max an hour away". "Max a year" is of the pay.
 */
const OF_ITS_OWN = String.raw`(?:of )?(?:\d{1,2}(?:[.,]\d)?(?:\s?[-–—]\s?\d{1,2})?(?:[\s-]\p{L}|(?:km|mi(?:les?)?|mins?)(?!\p{L})|\s?%|h(?:(?:ou)?rs?)?(?!\p{L}))|(?:an?(?!\s(?:year|month|week|day|hour)(?!\p{L}|\s(?:in|on|at|off|away|from)(?!\p{L})))|one|two|three|four|five|half|commute|travel|hours|days)(?!\p{L}))`;
/** What says an amount is the most they'd take, before it and after it. */
const MOST_BEFORE =
  /(?:(?<!\p{L})(?:under|below|(?:less|lower) than|at (?:the )?most|up to|as (?:much|high) as|max(?:imum)?|capped(?: at)?|not exceeding)[.:]?|[<≤]=?)\s*$/iu;
const MOST_AFTER = new RegExp(
  String.raw`^[.,]*\s*\(?(?:(?:max(?:imum)?|at (?:the )?most)(?!\s${OF_ITS_OWN})|tops|(?:or|and) (?:less|under|below|lower)(?!\s*[\p{Sc}\d]))(?!\p{L})`,
  'iu',
);
/** The most of the next amount: "min £60k, max £80k". */
const MOST_NEXT = /^[.,]*\s*(?:max(?:imum)?|at (?:the )?most)[.:]?\s*[\p{Sc}\d]/iu;
/** "No", "not" and "won't", with what they don't want: "no jobs", "don't show me anything". */
const NO_JOBS = String.raw`(?<!\p{L})(?:no|not|nothing|never|cannot|(?:do|does|wo|would|ca|is|are)n['’]?t)(?:\s(?:jobs?|roles?|positions?|offers?|work|anything|something|that|which|with|an?|salary|pay(?:s|ing)?|show|take|accept|want|consider|interested|looking|go|be|me|in|for|to|any|willing|earn|get|paid)){0,6}`;
/** "No more than", "not over", "nothing that pays above": what comes next is the most. */
const NOT = new RegExp(String.raw`${NO_JOBS}\s*$`, 'iu');
/** "No jobs under", "won't take less than": what comes next is the least. */
const NOT_UNDER = new RegExp(String.raw`${NO_JOBS}\s(?:under|below|(?:less|lower) than)\s*$`, 'iu');
/**
 * What a number that isn't pay counts: "over 10,000 users". "Staff" and "people" start a title too,
 * as in "150k staff engineer".
 */
const COUNTED =
  /^[\s-]*(?:active |paying )?(?:(?:employee|person|people|staff|user|customer|member|strong|star)[\s-](?:company|start-?up|business|firm|organi[sz]ation|team|app|platform|product|community|repo)|employees|workers|users|customers|clients|members|subscribers|followers|students|players|downloads|stars|hours|(?:people|staff)(?!\s+(?!(?:in|at|and|or|who|that|which|with|working|on|for|across|to|worldwide|globally)(?!\p{L}))\p{L}))(?!\p{L})/iu;
/** What kind of bonus or allowance it is, in a word or two, but not "£60k plus" or "£60k with a". */
const KIND = String.raw`(?:(?:learning (?:and|&) development|l&d)\s|(?:(?!(?:plus|and|with|or|no|not|an?|inc(?:l(?:uding|udes|usive)?)?|exc?(?:l(?:uding|usive)?)?|without|before|offer(?:s|ing)?|that|has|have|having|remote|hybrid|jobs?|roles?|good|great|generous)\s)\p{L}[\p{L}-]*\s){0,2})`;
/** What makes one a company's money, or only a part of the pay: "$5 million", "a £5k joining bonus". */
const OTHER_MONEY = new RegExp(
  String.raw`^\s?(?:(?:m|mn|million|bn|billion)|(?:(?:in|of|worth of) )?(?:(?:cash|company) )?${EXTRAS}|${KIND}(?:bonus(?:es)?|allowance|stipend|budget)|signing(?! \p{L})|sign(?:ing)?[- ]on|(?:relocation|moving|travel|training|learning|housing) (?:grant|package)|pension|[am]rr|revenue|funding)(?!\p{L}|&|(?<!(?:bonus(?:es)?|allowance|stipend)(?= (?:job|role|position))) ${TITLE}s?(?!\p{L}))`,
  'iu',
);

const OTHER_BEFORE =
  /(?<!\p{L})(?:bonus|allowance|stipend|grant|budget|funding|revenue|relocation(?: package)?) (?:of|worth) $/iu;
/** Only a small amount is for moving: "£5k relocation", but not "£60k relocation help". */
const TO_MOVE = /^\s?(?:relocation|moving)(?!\p{L})/iu;

/** A time that isn't read, or what else it's paid for: "a fortnight", "per article". */
const OTHER_TIME =
  /^\s?(?:(?:per|each|every) [\p{L}\d]|a (?:shift|fortnight|session|visit|piece|night)(?!\p{L})|fortnightly|bi-?(?:weekly|monthly))/iu;

/** The times that aren't a year, by the letter or two their names start with. */
const SPANS: readonly (readonly [RegExp, Pay['per']])[] = [
  [/^(?:mo|m$|cm$)/, 'month'],
  [/^w/, 'week'],
  [/^d/, 'day'],
  [/^h/, 'hour'],
];
/** The time in the words before an amount: "a day rate of £500". */
const RATE = /(?<!\p{L})(?:day|daily|hourly|weekly|monthly|annual|yearly)(?!\p{L})/iu;

const READ_AS = MARKS.map(([code, ways]) => [code, new RegExp(`^(?:${ways})$`, 'iu')] as const);
/** A currency by its mark: a code, or "$" or "kr" for one of several. */
const currencyOf = (mark: string) => {
  const joined = mark.replace(/\s(?=\$)/, '');
  return READ_AS.find(([, ways]) => ways.test(joined))?.[0] ?? mark;
};

/** Under this it's a month's pay where nothing says for how long: "over €4,500". */
const LEAST_A_YEAR = 10_000;
/** Under this it's no pay at all: "over £5". */
const LEAST = 500;
/** The currencies one of which is about a dollar or more. */
const STRONG = /^(?:\$|GBP|EUR|CHF|(?:US|CA|AU|NZ|SG)D)$/;
/** The most a year that pay by a shorter time comes to, by what the currency is worth. */
const MOST: readonly (readonly [RegExp, number])[] = [
  [STRONG, 1_000_000],
  [/^(?:TRY|UAH|TWD|THB|EGP|PHP)$/, 10_000_000],
  [/^(?:ISK|INR|PKR|JPY|KES)$/, 50_000_000],
  [/^HUF$/, 100_000_000],
  [/^(?:KRW|NGN|ARS|COP|CLP)$/, 3_000_000_000],
  [/^(?:IDR|VND)$/, 5_000_000_000],
  [/./, 5_000_000],
];
/**
 * Whether an amount is a year's, whatever time is said beside it: "£60k an hour away", "£60k daily
 * commute", "£60k monthly travel". With no currency said, one a month could be in any.
 */
function isAYears(min: number, per: Pay['per'], inAYear: number, mark?: string): boolean {
  if (min < LEAST_A_YEAR || per === 'year') return false;
  if (mark === undefined) return per !== 'month' && inAYear > 2_000_000;
  const most = MOST.find(([marks]) => marks.test(mark))?.[1] ?? 0;
  return inAYear > most || (STRONG.test(mark) && min >= 45_000);
}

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
  const time = (
    times['per'] ??
    times['short'] ??
    times['perly'] ??
    RATE.exec(more)?.[0]
  )?.toLowerCase();
  const start = found.input.slice(0, found.index);
  const end = found.input.slice(found.index + found[0].length);
  const isNotUnder = NOT_UNDER.test(start);
  const isLeast = isNotUnder || IS_LEAST.test(more);
  // After a range it's of the top: "£60k to £80k max".
  const isMostAfter = top === '' && MOST_AFTER.test(end) && !(isLeast && MOST_NEXT.test(end));
  const isMost =
    !isNotUnder && (MOST_BEFORE.test(start) || (NOT.test(start) && isLeast) || isMostAfter);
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
  const country = marks[0] === '$' ? COUNTRY_BEFORE.exec(start + more)?.[1] : undefined;
  const mark =
    marks.find((said) => SEVERAL[said] === undefined) ??
    (country === undefined ? marks[0] : currencyOf(`${country}$`));
  const inAYear = (per: Pay['per']) => Math.round(yearly({ min, per } as Pay));
  const said =
    time === undefined ? undefined : (SPANS.find(([names]) => names.test(time))?.[1] ?? 'year');
  const per = said && isAYears(min, said, inAYear(said), mark) ? undefined : said;
  const atLeast = inAYear(per ?? (min < LEAST_A_YEAR ? 'month' : 'year'));
  if (per === undefined) {
    const isYear = mark === undefined && /^20\d\d$/.test(least);
    const isOther = min < LEAST_A_YEAR && (TO_MOVE.test(end) || OTHER_TIME.test(end));
    if (min < LEAST || isYear || isOther) return undefined;
  }
  if (mark === undefined && !MEANS_PAY.test(more) && !PAY_AFTER.test(found[0])) {
    // With nothing else to say it's pay: "60k", "over 5k", "over 60,000" or "500 a day", but not "a
    // 5k run", "over 700" nor "3 a week".
    const isLong = min >= LEAST_A_YEAR;
    const saysLeast = isLeast || LEAST_AFTER.test(found[0]);
    const signs = [isThousands, saysLeast, isLong].filter(Boolean).length;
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
