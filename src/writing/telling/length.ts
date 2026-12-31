import { wordsIn, type Rule } from '../../questions/rules';

/*
 * How long an answer runs (SPEC 4.14: "Code sets the length from the question and the box"). Three
 * taps are thirty words of fact, and an AI told only "keep it short" pads them out or clips them:
 * enough to say what they gave with a thought beside it, and no more.
 */

/** An answer's words, from the fewest to the most. */
export type Length = readonly [least: number, most: number];

/** What the facts' own words are multiplied by: said plainly, with one thought among them. */
const LEAST = 1.15;
const MOST = 1.6;
/** The shortest that reads as an answer, and the longest anybody types into a box unasked. */
const SHORTEST = 40;
const LONGEST = 120;
/** ... or, where they told it at length themselves. */
const LONGEST_TOLD = 160;
/** The words in a sentence: a plain one's, and at the most, before it runs on. */
const SENTENCE = 12;
const LONG_SENTENCE = 25;
/** A word with the space after it, in characters, a little over what everyday words come to. */
const LETTERS = 6;

const toFive = (words: number) => Math.round(words / 5) * 5;

/**
 * A little under a limit, as an AI counts badly; but not under the middle of a range, so "100 to
 * 120 words" leaves some to land in.
 */
const under = (limit: number, fewest: number) =>
  Math.max(limit * 0.9, fewest < limit ? (fewest + limit) / 2 : 0);

/**
 * The length for an answer from some facts, within what the question and its box ask: under a most,
 * with room to spare as an AI counts badly, and over a fewest.
 */
export function lengthFor(facts: readonly string[], rules: readonly Rule[]): Length {
  const given = facts.reduce((sum, fact) => sum + wordsIn(fact).length, 0);
  const longest = given > 90 ? LONGEST_TOLD : LONGEST;
  let most = Math.min(longest, Math.max(SHORTEST * 1.4, toFive(given * MOST)));
  let least = Math.min(most * 0.8, Math.max(SHORTEST, toFive(given * LEAST)));
  let fewestWords = 0;
  let fewestSentences = 0;
  for (const rule of rules) {
    if (rule.kind === 'fewest-words') fewestWords = Math.max(fewestWords, rule.count);
    if (rule.kind === 'fewest-sentences') fewestSentences = Math.max(fewestSentences, rule.count);
  }
  const fewest = Math.max(fewestWords, fewestSentences * SENTENCE);
  if (fewest > 0) {
    least = Math.max(least, fewest * 1.05);
    most = Math.max(most, fewest * 1.3);
  }
  for (const rule of rules) {
    if (rule.kind === 'most-words') most = Math.min(most, under(rule.count, fewest));
    if (rule.kind === 'most-characters') {
      most = Math.min(most, under(rule.count / LETTERS, fewest));
    }
    // How long a sentence runs is a guess, and the fewest words asked for isn't.
    if (rule.kind === 'most-sentences') {
      most = Math.min(most, Math.max(rule.count * LONG_SENTENCE, fewestWords * 1.1));
    }
  }
  const asked = Math.min(least, most * 0.8);
  return [
    Math.max(1, Math.floor(fewest < most ? Math.max(asked, fewest) : asked)),
    Math.max(2, Math.floor(most)),
  ];
}
