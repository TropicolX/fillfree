import type { Field } from '../page/snapshot/fields';

/*
 * Whether a question about pay or a start asks what the person has, or had, and not what they'd
 * like. A saved answer says only what they'd like: their salary range isn't what they earn now, nor
 * the day they could start when they began the job they have.
 */

const NOW = String.raw`\b(?:current(?:ly)?|present(?:ly)?|existing|at the moment|now|previous(?:ly)?|prior|former(?:ly)?|last|past|(?:most )?recent(?:ly)?|latest)\b`;
/** Said by the ones who ask, and nothing of the person: "we'd like to know", "we currently pay". */
const WE_ASK = /\bwe(?:'\p{L}+)?(?: (?:also|are|currently|do|now|only|will|would))* \p{L}+/gu;
/** Liking to know something isn't liking to earn it. */
const NOT_TO_KNOW = String.raw`(?! to (?!(?:be|earn|get|have|make|receive)\b))`;
const WANTED = String.raw`\b(?:expect\w*|desir\w*|require(?:ments?)?|(?:(?:woul|')d (?:you )?like|want\w*|wish\w*|hop(?:e|ing))${NOT_TO_KNOW}|aim\w*|seek\w*|looking for|(?<!\bon[- ])target\w*|asking|accept(?:able|ing)?|ideal|preferred)\b(?! currency)`;
/** Anything up to a word or a mark that sets two things side by side: "current and expected". */
const TOGETHER = String.raw`(?:(?!\b(?:and|or|vs|versus|plus|than)\b|[/&,+.;:?(|\n]|\s[-–—]\s).)*?`;

/** What they'd like, said as of now: "your current salary expectations", "currently looking for". */
const WANTED_NOW = new RegExp(`${NOW}${TOGETHER}${WANTED}|${WANTED}${TOGETHER}${NOW}`, 'g');
const SAYS_NOW = new RegExp(NOW);
/** What they earn, with no word for when: "How much do you earn?", "What are you paid?". */
const EARNS =
  /\b(?:do|did) you (?:earn|make)\b|\b(?:are|were) you (?:earning|making|paid|being paid)\b|\b(?:salary|pay|compensation) history\b/;
/** Theirs, and what they earn unless something says it's what they'd like: "What is your salary?". */
const WHAT_IS = /\bwhat(?:'s| is| are| was| were) your\b/;
const LIKED = new RegExp(
  String.raw`${WANTED}|\b(?:anticipated|aspirations?|goals?|minimum|needs?|preferences?)\b`,
);
/** Theirs to name for a new job, but in a part on a past one it's what that one paid. */
const RANGE = /\b(?:bands?|range)\b/;

/** The day a job they have, or had, began: "Current job start date", "Current or last role". */
const THEN = '(?:current|present|previous|prior|former|past|last|(?:most )?recent|latest)';
const JOB = String.raw`${THEN}(?:(?: or | and |\s?/\s?)${THEN})* (?:(?:full|part)[- ]time )?(?:jobs?|roles?|positions?|posts?|employment|employers?|compan(?:y|ies))`;
/** What a form has a part for each of, with the day each began: "Work experience", "Education". */
const PAST = String.raw`(?:[\p{L}&/-]+ ){0,3}(?:experiences?|history|education|studies|schools?|colleges?|universit(?:y|ies)|degrees?|courses?|qualifications?|volunteering)`;
const JOB_BEGAN = new RegExp(
  [
    String.raw`\b${JOB}\b\W{0,3}(?:'s )?start(?:ing)? date\b`,
    String.raw`\bstart(?:ing)? date(?:\W{1,3}| (?:of|in|at|for|with|on) )(?:your |the |my )?(?:${JOB}|${PAST})\b`,
    String.raw`\b${PAST}\W{1,3}start(?:ing)? date\b`,
  ].join('|'),
  'u',
);

/** Of a part as a whole. In a label they can be the job they'd take: "Internship start date". */
const ONLY_A_PART = String.raw`employment(?: record)?|(?:academic|career|educational|professional)(?= background)|internships|(?:employer|internship)(?= *#?\d)|military service|volunteer work|(?:licen[cs]es (?:and|&) )?certifications`;
/** What's asked of a new job, in a heading for both: "Availability and experience". */
const NEW_JOB_TOO =
  /\b(?:availability|compensation|expectations?|notice|pay|preferences?|salary)\b/;
/**
 * A part's own heading, for whatever it asks, with no word of something else after it: "Employment
 * details", "Work experience (optional)", but not "Employment type".
 */
const PAST_PART = new RegExp(
  String.raw`^(?:(?:your|my|the) )?(?:${PAST}|${JOB}|${ONLY_A_PART})(?: (?:and|&) training)?(?: (?:background|details?|info(?:rmation)?))?(?! *[\p{L}&])`,
  'u',
);
/** In such a part, still the job they'd take: "When could you start?", "Desired start date". */
const COULD_START =
  /\b(?:able|availab\w*|can|could|desired|earliest|ideal|like|notice|preferred|proposed|soon\w*|target)\b/;

const plain = (words: string) => words.toLowerCase().replaceAll('’', "'");
const asked = ({ label, group, hint }: Field) =>
  plain([label, group, hint].filter(Boolean).join('. '));
const isInPastPart = ({ group }: Field) =>
  PAST_PART.test(plain(group)) && !NEW_JOB_TOO.test(plain(group));

/** Whether a question about pay asks, or asks too, what they earn or have earned. */
export function asksWhatTheyEarn(field: Field): boolean {
  const inPastPart = isInPastPart(field);
  // The "current" of "Your current job" isn't the pay's: "Desired salary" can be asked there.
  const words = asked(inPastPart ? { ...field, group: '' } : field).replace(WE_ASK, ' ');
  const isTheirs = inPastPart || (WHAT_IS.test(words) && !RANGE.test(words));
  if (EARNS.test(words) || (isTheirs && !LIKED.test(words))) return true;
  return SAYS_NOW.test(words.replace(WANTED_NOW, ' '));
}

/** Whether a question about a start date is on a job they have or had, or on their studies. */
export const asksWhenAJobBegan = (field: Field): boolean =>
  isInPastPart(field)
    ? !COULD_START.test(plain(field.label))
    : [asked({ ...field, group: '' }), plain(field.group)].some((words) => JOB_BEGAN.test(words));
