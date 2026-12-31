import type { SalaryRange } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';

/*
 * Whether a saved salary range answers a question about the pay they'd like, in the question's own
 * terms: a year's pay doesn't say an hour's, pounds don't say dollars, and no range says whether
 * another one suits them. Where in doubt it doesn't, and the person is asked.
 */

type Per = SalaryRange['per'] | 'week' | 'day';

/** What each time to be paid for is called: "hourly", "per hour", "an hour", "/hr". */
const PERIODS: readonly (readonly [Per, RegExp])[] = [
  ['hour', /\bhourly\b|\b(?:per|an|each) (?:hour|hr)\b|\/ ?(?:hour|hr)\b/],
  ['day', /\bdaily\b|\bday rate\b|\b(?:per|a|each) day\b|\/ ?day\b/],
  ['week', /\bweekly\b|\b(?:per|a|each) week\b|\/ ?(?:week|wk)\b/],
  ['month', /\bmonthly\b|\b(?:per|a|each) month\b|\/ ?month\b/],
  ['year', /\bannual(?:ly)?\b|\byearly\b|\b(?:per|a|each) year\b|\bper annum\b|\/ ?(?:year|yr)\b/],
];
/** An hourly rate or else a salary, which is by the month or the year: "salary/hourly rate". */
const OR_SALARY =
  /\bhourly\b[^.;]*(?:\bor\b|\/)[^.;]*\bsalary\b|\bsalary\b[^.;]*(?:\bor\b|\/)[^.;]*\bhourly\b/;

/** Whether the question names a time to be paid for, and it isn't the range's. */
function isByAnother(words: string, per: Per): boolean {
  const named = PERIODS.filter(([, says]) => says.test(words)).map(([period]) => period);
  if (named.length === 0 || named.includes(per)) return false;
  return !(named.every((period) => period === 'hour') && OR_SALARY.test(words));
}

const CODES = new Set(Intl.supportedValuesOf('currency'));
/** The currencies a question names in words or by a sign, by what each is written with. */
const SIGNS: readonly (readonly [string, RegExp])[] = [
  ['$', /\$|\bdollars?\b/],
  ['€', /€|\beuros?\b/],
  ['£', /£|\bpounds?\b|\bsterling\b/],
  ['₹', /₹|\brupees?\b/],
  ['¥', /¥|\byen\b/],
  ['CHF', /\bfrancs?\b/],
  ['R', /\brand\b/],
  ['kr', /\bkron(?:a|er|or)\b/],
  ['lei', /\blei\b/],
  ['₺', /₺|\blira\b|\btl\b/],
  ['zł', /\bz[lł]oty(?:ch)?\b/],
];
const signOf = (currency: string): string | undefined =>
  new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
    .formatToParts(0)
    .find(({ type }) => type === 'currency')?.value;

/**
 * Whether the question names a currency, and it isn't the range's: by its code first, as "$93,000
 * CAD" is, then by its sign, which more than one can share.
 */
function isInAnother(asked: string, currency: string): boolean {
  const codes = (asked.match(/\b[A-Z]{3}\b/g) ?? []).filter((code) => CODES.has(code));
  if (codes.length > 0) return !codes.includes(currency);
  const words = asked.toLowerCase();
  const signs = SIGNS.filter(([, says]) => says.test(words)).map(([sign]) => sign);
  return signs.length > 0 && !signs.includes(signOf(currency) ?? '');
}

/** Asked whether another range suits them, or in which currency they'd be paid. */
const NOT_FOR_A_RANGE = new RegExp(
  [
    String.raw`\b(?:do(?:es)?|is|are|confirm (?:if|that|whether))\b[^.?!]*\b(?:acceptable|align(?:s|ed)?|falls?|fits?|in line|match(?:es)?|meets?|within)\b`,
    String.raw`^\W*(?:preferred )?currency\b|\b(?:what|which) currency\b`,
  ].join('|'),
);

/** Whether the range they saved is an answer to a question about the pay they'd like. */
export function takesRange({ label, group, hint }: Field, { currency, per }: SalaryRange): boolean {
  const asked = [label, group, hint].filter(Boolean).join('. ');
  return !(
    isByAnother(asked.toLowerCase(), per) ||
    isInAnother(asked, currency) ||
    // Its own words alone: a hint can say what their answer is weighed against.
    NOT_FOR_A_RANGE.test(label.toLowerCase())
  );
}
