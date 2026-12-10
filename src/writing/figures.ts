/*
 * Sums of money, said by how big they are (SPEC 4.14: "… and sensitive figures are made general,
 * unless the person says otherwise"). A request
 * sends a sum in their words as its size, never the sum: "£240k" is "[a sum in the hundreds of
 * thousands of pounds]", and the model says it so it fits ("a six-figure saving"), which code can't
 * in every place ("a £3m budget"). Shares and counts stay as they are: "30%" and "4 people" are
 * what a story did, not what an employer keeps to itself.
 */

/** Each currency as a request calls it, by every way it's written: sign, code or word. */
const CURRENCIES: Readonly<Record<string, string>> = {
  '£': 'pounds',
  gbp: 'pounds',
  pound: 'pounds',
  pounds: 'pounds',
  quid: 'pounds',
  '€': 'euros',
  eur: 'euros',
  euro: 'euros',
  euros: 'euros',
  $: 'dollars',
  usd: 'dollars',
  dollar: 'dollars',
  dollars: 'dollars',
  bucks: 'dollars',
  us$: 'US dollars',
  c$: 'Canadian dollars',
  cad: 'Canadian dollars',
  a$: 'Australian dollars',
  aud: 'Australian dollars',
  nz$: 'New Zealand dollars',
  nzd: 'New Zealand dollars',
  s$: 'Singapore dollars',
  sgd: 'Singapore dollars',
  hk$: 'Hong Kong dollars',
  hkd: 'Hong Kong dollars',
  '₦': 'naira',
  ngn: 'naira',
  naira: 'naira',
  '₹': 'rupees',
  inr: 'rupees',
  rupee: 'rupees',
  rupees: 'rupees',
  '¥': 'yen',
  jpy: 'yen',
  yen: 'yen',
  cny: 'yuan',
  yuan: 'yuan',
  chf: 'Swiss francs',
  franc: 'francs',
  francs: 'francs',
  zar: 'rand',
  rand: 'rand',
  kes: 'Kenyan shillings',
  shilling: 'shillings',
  shillings: 'shillings',
  ghs: 'cedis',
  '₵': 'cedis',
  cedi: 'cedis',
  cedis: 'cedis',
  aed: 'dirhams',
  dirham: 'dirhams',
  dirhams: 'dirhams',
  sar: 'riyals',
  riyal: 'riyals',
  riyals: 'riyals',
  r$: 'reais',
  brl: 'reais',
  reais: 'reais',
  mxn: 'pesos',
  peso: 'pesos',
  pesos: 'pesos',
  sek: 'kronor',
  nok: 'kroner',
  dkk: 'kroner',
  kronor: 'kronor',
  kroner: 'kroner',
  pln: 'zloty',
  zloty: 'zloty',
  '₩': 'won',
  won: 'won',
  '₽': 'roubles',
  '₺': 'lira',
  '₪': 'shekels',
};

/** A currency's sign: "£", "US$", "₦". */
const SIGN = String.raw`(?:US|C|A|NZ|S|HK|R)\$|[£€$₦₹¥₵₩₽₺₪]`;

/** A currency's code: "GBP", "usd", written on to its number too ("USD240k"). */
const CODE = String.raw`\b(?:GBP|EUR|USD|CAD|AUD|NZD|SGD|HKD|NGN|INR|JPY|CNY|CHF|ZAR|KES|GHS|AED|SAR|BRL|MXN|SEK|NOK|DKK|PLN)(?![a-z])`;

/** A currency's name after a sum: "pounds", "rupees". */
const NAME = String.raw`\b(?:pounds?|quid|euros?|dollars?|bucks|naira|rupees?|yen|yuan|francs?|rand|shillings?|cedis?|dirhams?|riyals?|reais|pesos?|kronor|kroner|zloty|won)\b`;

/**
 * A number however it's written: thousands grouped by commas, dots, spaces or apostrophes
 * ("2,500", "2.500", "5 000", "12'000"), or not, with a decimal part or not.
 */
const NUMBER = String.raw`(?<![\d.,'’])(?:\d{1,3}(?:[,. '’\u00a0\u202f]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)*)(?![\d])`;

/** A scale after a number: "k", "m", "bn", "thousand", "million", "billion". */
const SCALED = String.raw`(?:\s?(?:thousand|million|billion)\b|(?:k|m|bn)\b)?`;

/** Between the two ends of a range: a dash, "to" or "and", with any spaces around it. */
const JOIN = String.raw`\s?(?:-|–|—|to|and)\s?`;

/** Number words a sum may be said in: "a million pounds", "two thousand dollars". */
const IN_WORDS: Readonly<Record<string, number>> = {
  a: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  several: 3,
};

const SCALE: Readonly<Record<string, number>> = {
  thousand: 1e3,
  k: 1e3,
  million: 1e6,
  m: 1e6,
  billion: 1e9,
  bn: 1e9,
};

/**
 * A number as its language writes it, without a scale: thousands grouped by commas, dots, spaces
 * or apostrophes, and a decimal part after a dot or a comma. "2,500", "2.500" and "2 500" are
 * 2500; "2,5" and "2.5" are 2.5.
 */
export function numberOf(written: string): number {
  const plain = written.replace(/[ '’\u00a0\u202f]/g, '');
  return /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(plain)
    ? Number(plain.replace(/,/g, ''))
    : /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(plain)
      ? Number(plain.replace(/\./g, '').replace(',', '.'))
      : Number(plain.replace(',', '.'));
}

/** What a number is worth, with its scale: "2,500" and "2.500" are 2500, "2.5m" 2500000. */
function worth(written: string): number {
  const [, number = '', scale = ''] =
    /^(.*?)\s?(thousand|million|billion|k|m|bn)?$/i.exec(written.trim()) ?? [];
  return numberOf(number) * (SCALE[scale.toLowerCase()] ?? 1);
}

/** What a currency mark is called in a request: "£" and "GBP" are "pounds". */
/** What a currency mark is called in a request: "£" and "GBP" are "pounds". */
const currencyOf = (mark: string): string | undefined => CURRENCIES[mark.trim().toLowerCase()];

/**
 * A mark that's an everyday word or abbreviation too ("a team of 5 won", "12 SAR missions", "40
 * cad files"): money only beside a number that looks like it.
 */
const AMBIGUOUS = new Set(['won', 'rand', 'cad', 'aed', 'sar']);

/** Whether a number looks like money: a thousand or more, however it's grouped or scaled. */
const moneyShaped = (amount: string) => worth(amount) >= 1e3;

/** The currency of a mark beside a number, where the number looks like money for that mark. */
const currencyNear = (mark: string, amount: string): string | undefined =>
  AMBIGUOUS.has(mark.trim().toLowerCase()) && !moneyShaped(amount) ? undefined : currencyOf(mark);

/**
 * A mark after a number: a sign or code not followed by another number, as that's the next sum's
 * ("In 2023 £240k" is a year and a sum), or a currency's name.
 */
const AFTER = String.raw`(?:${SIGN}|${CODE})(?!\s?\d)|${NAME}`;

/**
 * The ways a sum is written, each found on its own: its currency before it or after it, as one
 * figure or a range, or in words. Where two overlap, the longer is the sum (`sumsIn`).
 */
const FORMS: readonly {
  find: RegExp;
  read: (found: RegExpMatchArray, at: number) => Sum | undefined;
}[] = [
  {
    // "£240k", "USD 2,500", "€5 000".
    find: new RegExp(String.raw`(${SIGN}|${CODE})\s?(${NUMBER}${SCALED})`, 'gi'),
    read: ([said, mark = '', amount = ''], at) =>
      sum(at, said, worth(amount), currencyNear(mark, amount)),
  },
  {
    // "2.500 €", "50,000 rupees", "12,000 CAD".
    find: new RegExp(String.raw`(${NUMBER}${SCALED})\s?(${AFTER})`, 'gi'),
    read: ([said, amount = '', mark = ''], at) =>
      sum(at, said, worth(amount), currencyNear(mark, amount)),
  },
  {
    // "a million pounds", "two thousand dollars".
    find: new RegExp(
      String.raw`\b(${Object.keys(IN_WORDS).join('|')}) (thousand|million|billion) (${NAME})`,
      'gi',
    ),
    read: ([said, count = '', scale = '', mark = ''], at) =>
      sum(
        at,
        said,
        (IN_WORDS[count.toLowerCase()] ?? 1) * (SCALE[scale.toLowerCase()] ?? 1),
        currencyOf(mark),
      ),
  },
  {
    // "£40-50k", "£200k to £300k", "between £5k and 10k".
    find: new RegExp(
      String.raw`(${SIGN}|${CODE})\s?(${NUMBER}${SCALED})(${JOIN})(${SIGN}|${CODE})?\s?(${NUMBER}${SCALED})`,
      'gi',
    ),
    read: ([said, mark = '', low = '', join = '', again, high = ''], at) =>
      range(at, said, low, join, again, high, currencyNear(mark, high)),
  },
  {
    // "40 to 50 thousand pounds", "2.000–3.000 €".
    find: new RegExp(
      String.raw`(${NUMBER}${SCALED})(${JOIN})(${NUMBER}${SCALED})\s?(${AFTER})`,
      'gi',
    ),
    read: ([said, low = '', join = '', high = '', mark = ''], at) =>
      range(at, said, low, join, undefined, high, currencyNear(mark, high)),
  },
];

/** A sum found, where its currency is one fillfree knows. */
const sum = (at: number, said: string, value: number, currency: string | undefined) =>
  currency === undefined || value <= 0 ? undefined : { at, said, value, currency };

/**
 * A range found, as one sum sized by its larger end. Only a dash written tight is a range by
 * itself ("40-50k"): joined by a word or a spaced dash, as an aside after a sum ("£240k — 12
 * people"), its second end needs its own currency or scale ("£200k and 300k").
 */
function range(
  at: number,
  said: string,
  low: string,
  join: string,
  again: string | undefined,
  high: string,
  currency: string | undefined,
): Sum | undefined {
  const tight = /^[-–]$/.test(join);
  const scaled = /(?:thousand|million|billion|k|m|bn)$/i.test(high.trim());
  if (!tight && again === undefined && !scaled) return undefined;
  const [lower, upper] = [worth(low), worth(high)];
  const value = Number.isFinite(lower) && Number.isFinite(upper) ? Math.max(lower, upper) : NaN;
  return sum(at, said, value, currency);
}

/** How big a sum is, in words a request can say: "the hundreds of thousands". */
function sizeOf(value: number): string | undefined {
  const sizes: readonly [number, string][] = [
    [1e9, 'the billions'],
    [1e8, 'the hundreds of millions'],
    [1e7, 'the tens of millions'],
    [1e6, 'the millions'],
    [1e5, 'the hundreds of thousands'],
    [1e4, 'the tens of thousands'],
    [1e3, 'the thousands'],
    [1e2, 'the hundreds'],
  ];
  return sizes.find(([least]) => value >= least)?.[1];
}

/** A sum in some words: where it is, what it says, what it's worth and in what. */
interface Sum {
  at: number;
  said: string;
  value: number;
  currency: string;
}

/**
 * The sums of money in some words, in order: every way one is written (`FORMS`), the longer
 * where two overlap, so a range is one sum and not the two in it. One that can't be valued
 * still counts, and goes as a sum of money, never as written.
 */
export function sumsIn(words: string): Sum[] {
  const found = FORMS.flatMap(({ find, read }) =>
    [...words.matchAll(find)].flatMap((match) => read(match, match.index) ?? []),
  ).sort((one, other) => one.at - other.at || other.said.length - one.said.length);
  const sums: Sum[] = [];
  for (const each of found) {
    const last = sums.at(-1);
    if (last !== undefined && each.at < last.at + last.said.length) continue;
    sums.push(each);
  }
  return sums;
}

/** What a request says for a sum: how big it is, in its currency. */
const sizeWords = ({ value, currency }: Sum) => {
  if (!Number.isFinite(value)) return '[a sum of money]';
  const size = sizeOf(value);
  return size === undefined
    ? `[a sum under a hundred ${currency}]`
    : `[a sum in ${size} of ${currency}]`;
};

/** Some words with each sum of money in them said by how big it is (`sizeWords`). */
export function madeGeneral(words: string): string {
  let said = '';
  let from = 0;
  for (const sum of sumsIn(words)) {
    said += words.slice(from, sum.at) + sizeWords(sum);
    from = sum.at + sum.said.length;
  }
  return said + words.slice(from);
}

/** What a request says of a sum made general, where it has one. */
export const SUMS_WORDS =
  'A sum in square brackets is how big a sum of money was, not the sum: say it by its size, as "a six-figure saving" or "thousands of pounds" does, never as an amount.';

/** A figure in their words that no fact they confirmed gives, as the request sends it. */
export const UNCONFIRMED = '[a number they didn’t confirm]';

/** How the request says to read a figure held back. */
export const UNCONFIRMED_WORDS =
  'A number in square brackets is one they didn’t confirm: leave it out, and never guess it.';

/** Whether some words have a figure held back in them, as sent or copied into a draft. */
export const hasUnconfirmed = (words: string): boolean => words.includes('[a number ');

/** Whether some words have a sum made general in them, so the request says how to read one. */
export const hasGeneralSums = (words: string): boolean => words.includes('[a sum ');

/** The number of figures in each sum: "six" for "£240k". */
export const figuresOfSums = (words: string): string[] =>
  sumsIn(words).flatMap(({ value }) =>
    Number.isFinite(value) ? [String(Math.floor(Math.log10(value)) + 1)] : [],
  );

/** Numbers a figure count can be written in: "six-figure", "6-figure". */
const COUNTS: Readonly<Record<string, string>> = {
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
};

/**
 * Some words without the sizes of their sums said as a sum made general lets a draft say them,
 * "a six-figure saving" for "£240k", so the check of figures they never gave reads only the rest:
 * a "6" said anywhere else is still held to their words. `story` is their words.
 */
export function withoutSizes(words: string, story: string): string {
  const counts = new Set(figuresOfSums(story));
  return words.replace(/\b(\d+|[a-z]+)([- ]figure)\b/gi, (whole, count: string, figure: string) =>
    counts.has(COUNTS[count.toLowerCase()] ?? count) ? figure : whole,
  );
}

/**
 * What can follow "the two" or "the three" that points back at what was just named, as no noun
 * can: a verb, a word that says how, or a phrase that says it ("the two go together", "the two
 * in step", "these three were mine"). Not a bare "in" or "and", which a count can take too ("the
 * ten in my team", "the twelve and trained them").
 */
const AFTER_POINTING_BACK = [
  'go|goes|went|are|were|is|was|have|has|had|fit|fits|work|works|worked|meet|met|belong',
  'connect|connected|overlap|seem|seemed|feel|felt|matter|mattered|sit|sat|come|came',
  'can|could|will|would|should|must|might|may|together|alike|apart|both|each|also|always',
  'never|often|in\\s+step|in\\s+sync|in\\s+line|in\\s+turn',
].join('|');

/**
 * "Two" or "three" after "the", "these" or "those" with no noun after it, which counts nothing
 * but what was just named ("the two go together", "between the two."). "The two crews" and "the
 * two of us" are counts, and so is any bigger number, which is far more often a headcount
 * ("I led the ten.").
 */
const POINTING_BACK = new RegExp(
  '\\b(the|these|those)\\s+(?:two|three)' +
    `(?=\\s*(?:[.,;:!?)]|$)|\\s+(?:${AFTER_POINTING_BACK})\\b)`,
  'gi',
);

/** Some words without a number that points back (`POINTING_BACK`), for the check of figures. */
export const withoutPointingBack = (words: string): string => words.replace(POINTING_BACK, '$1');
