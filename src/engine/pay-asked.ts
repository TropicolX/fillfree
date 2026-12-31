import type { SalaryRange } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';
import { namesAnotherCurrency } from './currency-named';

/*
 * Whether a saved salary range answers a question about the pay they'd like, in the question's own
 * terms: a year's pay doesn't say an hour's, pounds don't say dollars, and no range says whether
 * another one suits them. Where in doubt it doesn't, and the person is asked.
 */

type Per = SalaryRange['per'] | 'fortnight' | 'week' | 'day';

/**
 * A time to be paid for, however it's put: "per hour", "an hour", "by the hour", "/hour". Not one
 * to work in: "40 hours per week", "37.5h/week", "2 days a week".
 */
const by = (time: string) =>
  String.raw`(?<!(?:\b(?:days|hours|hrs)|\d ?h) ?)(?:\b(?:per|an?|each|every|by the)[ -](?:calendar |working )?(?:${time})\b|\/ ?(?:${time})\b)`;
const PERIODS: readonly (readonly [Per, RegExp])[] = [
  ['hour', new RegExp(String.raw`\bhourly\b|${by('hour|hr')}|\/ ?h\b|\bp\.h\b|[$£€] ?ph\b`)],
  ['day', new RegExp(String.raw`\bdaily\b|\bday rate\b|${by('day|diem')}`)],
  ['week', new RegExp(String.raw`\bweekly\b|${by('week|wk')}|\bp\.w\b|[$£€] ?pw\b`)],
  ['fortnight', new RegExp(String.raw`\bfortnightly\b|\bbi-?weekly\b|${by('fortnight')}`)],
  [
    'month',
    new RegExp(String.raw`\bmonthly\b|${by('month|mth|mo')}|\bpcm\b|(?<!\d )\bp\.m\b|[$£€] ?pm\b`),
  ],
  ['year', new RegExp(String.raw`\bannual(?:ly)?\b|\byearly\b|${by('annum|year|yr')}|\bp\.a\b`)],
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

/** Asking to be told, politely: "Could you share …", "Would you be able to tell us …". */
const TELL = String.raw`you(?: \w+){0,4} (?:advise|confirm|give|include|indicate|let|list|provide|specify|state|tell|share|sharing|telling)\b`;
/** Asking what they have in mind: "Do you have a desired salary?", not "any objection to the pay". */
const HAVE = String.raw`you have (?:(?:an?|annual|any|base|desired|expected|minimum|particular|preferred|specific|target) )*(?:compensation|pay|salary)\b`;
const OPENS = '(?:are|can|could|did|do|does|has|have|is|was|were|will|would)';
/** Whom it's asked of, right after that: "and will it suit you", but not "and will consider". */
const ASKED_OF = '(?:an?|it|our|that|the|these|this|those|we|you|your)';
/**
 * A question for a yes or a no, by how it or a part of it opens: "Does our range suit you?", "…,
 * and does it fall within the posted one?", "Please confirm the range works", "Tell us if it
 * does". Not a note: "Will not affect your application." Or one on the currency alone.
 */
const NOT_FOR_A_RANGE = new RegExp(
  [
    String.raw`(?:(?:^|[.?!:;,()—] *| [-–] )${OPENS}|\b(?:and|but|or) ${OPENS}(?= ${ASKED_OF}\b))\b(?! (?:be\b|not\b|${TELL}|${HAVE}))`,
    // All but "confirm your salary expectations".
    String.raw`\bconfirm (?!(?:desired|expected|what|your|(?:(?:annual|base|minimum|target) )?salary (?:expectation|requirement)s?)\b)`,
    String.raw`\b(?:advise|indicate|know|say|specify|state|tell (?:me|us)) (?:if|whether)\b`,
    String.raw`^\W*(?:(?:desired|preferred|salary) |(?:in )?(?:what|which) )?currency\b`,
  ].join('|'),
);

/** Whether the range they saved is an answer to a question about the pay they'd like. */
export function takesRange({ label, group, hint }: Field, { currency, per }: SalaryRange): boolean {
  const asked = [label, group, hint].filter(Boolean).join('. ');
  return !(
    isByAnother(asked.toLowerCase(), per) ||
    namesAnotherCurrency(asked, currency) ||
    // Its own words alone: a hint can say what their answer is weighed against.
    NOT_FOR_A_RANGE.test(label.toLowerCase())
  );
}
