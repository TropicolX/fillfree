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
/** A word with the space after it, in characters, a little over what everyday words come to. */
const LETTERS = 6;

const toFive = (words: number) => Math.round(words / 5) * 5;

/**
 * The length for an answer from some facts, within what the question and its box ask: under a most,
 * with room to spare as an AI counts badly, and over a fewest.
 */
export function lengthFor(facts: readonly string[], rules: readonly Rule[]): Length {
  const given = facts.reduce((sum, fact) => sum + wordsIn(fact).length, 0);
  const longest = given > 90 ? LONGEST_TOLD : LONGEST;
  let most = Math.min(longest, Math.max(SHORTEST * 1.4, toFive(given * MOST)));
  let least = Math.min(most * 0.8, Math.max(SHORTEST, toFive(given * LEAST)));
  for (const rule of rules) {
    if (rule.kind === 'fewest-words') {
      least = Math.max(least, rule.count * 1.05);
      most = Math.max(most, rule.count * 1.3);
    }
  }
  for (const rule of rules) {
    if (rule.kind === 'most-words') most = Math.min(most, rule.count * 0.9);
    if (rule.kind === 'most-characters') most = Math.min(most, (rule.count * 0.9) / LETTERS);
  }
  return [Math.max(1, Math.floor(Math.min(least, most * 0.8))), Math.max(2, Math.floor(most))];
}
