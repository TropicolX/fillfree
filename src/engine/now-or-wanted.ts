import { CURRENCY_CODES } from '../bank/currencies';
import type { Field } from '../page/snapshot/fields';
import type { Topic } from './classify';

/*
 * Whether a question about pay or a start asks what the person has, or had, and not what they'd
 * like. A saved answer says only what they'd like: their salary range isn't what they earn now, nor
 * the day they could start when they began the job they have.
 */

const NOW = String.raw`\b(?:current(?:ly)?|present(?:ly)?|existing|at the moment|now|history|previous(?:ly)?|prior|former(?:ly)?|last|past|(?:most )?recent(?:ly)?|latest)\b`;
/** Said by the ones who ask, and nothing of the person: "we'd like to know", "we currently pay". */
const WE_ASK = /\bwe(?:'\p{L}+)?(?: (?:also|are|currently|do|now|only|will|would))* \p{L}+/gu;
/** Liking to know something isn't liking to earn it. */
const NOT_TO_KNOW = String.raw`(?! to (?!(?:achieve|be|earn|get|have|make|receive)\b))`;
const WANTED = String.raw`\b(?:expect\w*|desir\w*|require(?:ments?)?|(?:(?:woul|')d (?:you )?like|want\w*|wish\w*|hop(?:e|ing))${NOT_TO_KNOW}|aim\w*|seek\w*|sought|request(?:ed|s)?|look(?:ing|out) for|looking to (?:achieve|be|earn|get|have|make|receive)|(?<!\bon[- ])target\w*|asking|accept(?:able|ing)?|ideal|preferred)\b(?! currency)`;
/** Anything up to a word or a mark that sets two things side by side: "current and expected". */
const TOGETHER = String.raw`(?:(?!\b(?:and|as well as|or|plus|so|than|versus|vs|with)\b|[/&,+.;:?(|\n]|\s[-–—]\s).)*?`;

/** What they'd like, said as of now: "your current salary expectations", "currently looking for". */
const WANTED_NOW = new RegExp(`${NOW}${TOGETHER}${WANTED}|${WANTED}${TOGETHER}${NOW}`, 'g');
const SAYS_NOW = new RegExp(NOW);
/** "Required salary" is what they'd need, where "Salary (required)" is about the box. */
const LIKED = new RegExp(
  String.raw`${WANTED}|\b(?:anticipated|aspirations?|goals?|minimum|needs?|preferences?|required (?:[a-z]+ )?(?:compensation|pay|salary))\b`,
);
/** Pay, or having it: "What do you earn?", "How much are you paid?", "What are you on?" */
const PAY =
  /\b(?:compensation|ctc|earn\w*|mak(?:e|ing)|paid|pay|receiv\w*|remuneration|salary|wages?)\b|\byou on\b/;
const YOURS = /\byour?\b/;
/** Theirs to name for a new job, but in a part on a past one it's what that one paid. */
const RANGE = /\b(?:bands?|range)\b/;
const WHAT_IS = /\bwhat(?:'s| is| are) your\b/;
/** What a question on pay can say and still not say whose it is: "Annual salary (GBP, gross)". */
const SAYS_NEITHER = new Set([
  ...'salary compensation remuneration pay wage wages ctc package amount figure'.split(' '),
  ...'annual yearly per annum year base basic gross net total before tax full time'.split(' '),
  ...'a the and or in for this role position job'.split(' '),
  ...'please enter specify state required optional'.split(' '),
  ...'dollars euros pounds'.split(' '),
  ...CURRENCY_CODES.map((code) => code.toLowerCase()),
]);
function saysNeither(words: string): boolean {
  const said = RANGE.test(words) ? words.replace(RANGE, ' ').replace(WHAT_IS, ' ') : words;
  return (said.match(/[\p{L}']+/gu) ?? []).every((word) => SAYS_NEITHER.has(word));
}

/** The day a job they have, or had, began: "Current job start date", "Current or last role". */
const THEN = '(?:current|present|previous|prior|former|past|last|(?:most )?recent|latest)';
const JOB = String.raw`${THEN}(?:(?: \(?(?:or|and) |\s?/\s?)${THEN}\)?)* (?:(?:full|part)[- ]time |(?:\d+|two|three) )?(?:jobs?|roles?|positions?|posts?|employment|employers?|compan(?:y|ies)|organi[sz]ations?|workplaces?|firms?)`;
/** What a form has a part for each of, with the day each began: "Work experience", "Education". */
const PAST = String.raw`(?:experiences?|history|education|studies|schools?|colleges?|universit(?:y|ies)|degrees?|courses?|qualifications?|volunteering)`;
const JOB_BEGAN = new RegExp(
  [
    String.raw`\b${JOB}\b\W{0,3}(?:'s )?start(?:ing)? date\b`,
    String.raw`\bstart(?:ing)? date(?:\W{1,3}| (?:of|in|at|for|with|on) )(?:your |the |my )?(?:${JOB}|(?:[\p{L}&/-]+ ){0,3}${PAST})\b`,
    String.raw`\b${PAST}\W{1,3}start(?:ing)? date\b`,
    String.raw`\bwhat was your (?:[\p{L}-]+ ){0,2}start(?:ing)? date\b`,
  ].join('|'),
  'u',
);

/** What's said of a past job, or of studies, in a part's heading, whatever else it says. */
const PAST_PART = new RegExp(
  String.raw`\b(?:${PAST}|certifications?|employment|internships|licen[cs]es|military service|volunteer work|(?:academic|career|educational|professional) background|(?:employer|internship)(?= *#?\d))\b`,
);
const ON_A_JOB = new RegExp(String.raw`\b${JOB}\b`);
/** What says a heading is on the new job too: "Availability and experience", "Employment type". */
const NEW_JOB_TOO =
  /\b(?:application|availability|available for|compensation|desired|eligibility|expectations?|future|notice|pay|preferences?|salary|sought|terms|types?|you'd)\b/;
/**
 * The start they'd like, whatever's said beside it: "Earliest start date after your degree", but not
 * "Current job start date (preferred format MM/YYYY)".
 */
const OF_CHOICE = '(?:desired|earliest|ideal|preferred|proposed|soonest|target)';
const LIKED_START = new RegExp(
  String.raw`\b${OF_CHOICE}(?: (?:available|date|day|employment|job|possible|to))* start|\bstart(?:ing)? date\W{1,3}${OF_CHOICE}\b(?! \p{L})`,
  'u',
);
/** In a part on a past job, still on the one they'd take: "When could you start?". */
const COULD_START = /\b(?:able|availab\w*|can|could|like|notice|soon)\b/;

const plain = (words: string) => words.toLowerCase().replaceAll('’', "'");
const asked = ({ label, group, hint }: Field) =>
  plain([label, group, hint].filter(Boolean).join('. '));
/** Whether a field's part is on a past job or on studies: where in doubt, the person is asked. */
function isInPastPart({ group }: Field): boolean {
  const heading = plain(group);
  return ON_A_JOB.test(heading) || (PAST_PART.test(heading) && !NEW_JOB_TOO.test(heading));
}

/**
 * Whether a question about pay asks, or asks too, what they earn or have earned: where it says
 * neither that nor what they'd like, it does, unless it's no more than "Salary".
 */
export function asksWhatTheyEarn(field: Field): boolean {
  const label = plain(field.label);
  const inPastPart = isInPastPart(field);
  const isLiked = LIKED.test(label.replace(WE_ASK, ' '));
  // The "current" of a heading isn't the pay's: "Desired salary" can be asked in "Your current job".
  const words = asked(isLiked ? { ...field, group: '' } : field);
  if (SAYS_NOW.test(words.replace(WE_ASK, ' ').replace(WANTED_NOW, ' '))) return true;
  if (isLiked) return false;
  if (inPastPart || (PAY.test(label) && !saysNeither(label))) return true;
  // The label says no more than "Salary" or "Amount": its heading and its hint can.
  const around = asked({ ...field, label: '' }).replace(WE_ASK, ' ');
  if (LIKED.test(around)) return false;
  if (PAY.test(around) && YOURS.test(around) && !saysNeither(around)) return true;
  return !PAY.test(label) && !saysNeither(`${label} ${plain(field.group)}`);
}

/** When something ended, as a label or its heading says it: "End date (MM/YYYY)", "Date left". */
const ENDED =
  /^(?:end(?:ing)?|finish(?:ing)?|leaving) date\b|\bdate (?:ended|finished|left)\b|^(?:end(?:ed)?|finish(?:ed)?|to|until)\W*$/;
/** How soon a start's end comes after it, as "I currently work here" can stand between them. */
const SOON_AFTER = 2;

const asksItsEnd = ({ label, group }: Field) =>
  [label, group].some((words) => ENDED.test(plain(words).trim()));
const asksItsStart = (field: Field) => /\bstart(?:ed|ing)?\b/.test(asked({ ...field, hint: '' }));

/**
 * Whether a start date is asked with its end, among a form's fields: that's a job or a course they
 * had, though nothing else says so. The job they'd take has a start alone.
 */
export function hasItsEnd(field: Field, form: readonly Field[]): boolean {
  const label = plain(field.label);
  if (LIKED_START.test(label) || COULD_START.test(label)) return false;
  if (!asksItsStart(field)) return false;
  // The start's own parts aren't counted: its day, its month and its year.
  const from = form.slice(form.indexOf(field));
  const at = from.findIndex((next) => asksItsEnd(next) || !asksItsStart(next));
  return at !== -1 && from.slice(at, at + SOON_AFTER).some(asksItsEnd);
}

/** Whether a question about a start date is on a job they have or had, or on their studies. */
export function asksWhenAJobBegan(field: Field): boolean {
  const label = plain(field.label);
  if (LIKED_START.test(label)) return false;
  if (isInPastPart(field)) return !COULD_START.test(label);
  return JOB_BEGAN.test(asked({ ...field, group: '' }));
}

/**
 * Whether a question is on the pay or the start of a job or a course they have or had, by its
 * words, its part's heading or the end asked after it.
 */
export const asksOfThePast = (field: Field, topic: Topic, form: readonly Field[]): boolean =>
  topic === 'salary'
    ? asksWhatTheyEarn(field)
    : topic === 'start-date' && (asksWhenAJobBegan(field) || hasItsEnd(field, form));
