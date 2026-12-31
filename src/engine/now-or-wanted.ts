import type { Field } from '../page/snapshot/fields';

/*
 * Whether a question about pay or a start asks what the person has, or had, and not what they'd
 * like. A saved answer says only what they'd like: their salary range isn't what they earn now, nor
 * the day they could start when they began the job they have.
 */

const NOW = String.raw`\b(?:current(?:ly)?|present(?:ly)?|existing|at the moment|right now|now|previous(?:ly)?|prior|former(?:ly)?|last|past|(?:most )?recent(?:ly)?|latest)\b`;
const WANTED = String.raw`\b(?:expect\w*|desir\w*|requir\w*|want\w*|(?:woul|')d like|wish\w*|hop(?:e|ing)|aim\w*|seek\w*|looking for|target\w*|ask(?:ing)?|accept\w*|ideal\w*|preferred)\b`;
/** Anything up to a word or a mark that sets two things side by side: "current and expected". */
const TOGETHER = String.raw`(?:(?!\b(?:and|or|vs|versus|plus|than)\b|[/&,+.;:?\n]|\s[-–—]\s).)*?`;

/** What they'd like, said as of now: "your current salary expectations", "currently looking for". */
const WANTED_NOW = new RegExp(`${NOW}${TOGETHER}${WANTED}|${WANTED}${TOGETHER}${NOW}`, 'g');
const SAYS_NOW = new RegExp(NOW);
/** What they earn, with no word for when: "How much do you earn?", "What are you paid?". */
const EARNS =
  /\b(?:do|did) you (?:earn|make)\b|\b(?:are|were) you (?:earning|making|paid|being paid)\b|\b(?:salary|pay|compensation) history\b/;

/** The day a job they have, or had, began: "Current job start date". */
const JOB = String.raw`(?:current|present|previous|prior|former|last|(?:most )?recent|latest) (?:job|role|position|post|employment|employer|company)`;
const JOB_BEGAN = new RegExp(
  String.raw`\b${JOB}\b\W{0,3}(?:'s )?start(?:ing)? date\b|\bstart(?:ing)? date (?:of|in|at|for|with|on) (?:your |the |my )?${JOB}\b`,
);

const asked = ({ label, group, hint }: Field) =>
  [label, group, hint].filter(Boolean).join('. ').toLowerCase().replaceAll('’', "'");

/** Whether a question about pay asks, or asks too, what they earn or have earned. */
export function asksWhatTheyEarn(field: Field): boolean {
  const words = asked(field);
  return EARNS.test(words) || SAYS_NOW.test(words.replace(WANTED_NOW, ' '));
}

/** Whether a question about a start date is on a job they have or had. */
export const asksWhenAJobBegan = (field: Field): boolean => JOB_BEGAN.test(asked(field));
