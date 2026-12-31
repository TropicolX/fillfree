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
const WHAT_IS = /\bwhat(?:'s| is| are) your\b/;
const LIKED = new RegExp(String.raw`${WANTED}|\b(?:bands?|goals?|minimum|needs?|range)\b`);

/** The day a job they have, or had, began: "Current job start date", "Current or last role". */
const THEN = '(?:current|present|previous|prior|former|last|(?:most )?recent|latest)';
const JOB = String.raw`${THEN}(?:(?: or | and |\s?/\s?)${THEN})* (?:job|role|position|post|employment|employer|company)`;
const JOB_BEGAN = new RegExp(
  String.raw`\b${JOB}\b\W{0,3}(?:'s )?start(?:ing)? date\b|\bstart(?:ing)? date(?:\W{1,3}| (?:of|in|at|for|with|on) )(?:your |the |my )?${JOB}\b`,
);

const asked = ({ label, group, hint }: Field) =>
  [label, group, hint].filter(Boolean).join('. ').toLowerCase().replaceAll('’', "'");

/** Whether a question about pay asks, or asks too, what they earn or have earned. */
export function asksWhatTheyEarn(field: Field): boolean {
  const words = asked(field).replace(WE_ASK, ' ');
  if (EARNS.test(words) || (WHAT_IS.test(words) && !LIKED.test(words))) return true;
  return SAYS_NOW.test(words.replace(WANTED_NOW, ' '));
}

/** Whether a question about a start date is on a job they have or had. */
export const asksWhenAJobBegan = (field: Field): boolean => JOB_BEGAN.test(asked(field));
