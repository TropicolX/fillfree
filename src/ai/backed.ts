/*
 * Checks on what an AI said against the text it read: a passage it copied is in the text word
 * for word, and each figure and name in its own words is in what it read. Where a passage is
 * found, what's kept is the text's own words for it, never the AI's.
 */

/** Text on one line, each run of spaces one space. */
export const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Text as compared: one case, and one kind of quote and of dash, each a character as before. */
export const compared = (text: string) =>
  text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, '-');

/** A passage this short could be found anywhere, so it proves nothing. */
const FEWEST_PASSAGE_WORDS = 3;

/**
 * The text's own words for a passage copied from it, where it's there word for word (spacing,
 * case, curly quotes and dashes aside) and long enough to prove it, `fewest` words; else none.
 * A check that holds what's said to the passage itself may take a shorter one.
 */
export function foundIn(
  passage: string,
  text: string,
  { fewest = FEWEST_PASSAGE_WORDS } = {},
): string | undefined {
  const whole = flat(text);
  const from = compared(flat(passage));
  const at = compared(whole).indexOf(from);
  const theirs = whole.slice(at, at + from.length);
  // Not there, or there but where a change of case changed its length.
  if (from === '' || at < 0 || compared(theirs) !== from) return undefined;
  return from.split(' ').length < fewest ? undefined : theirs;
}

/**
 * What in some words must come from what was read: every figure, and every word with a capital
 * past the first, which names something (a place, a product, a company). With `first`, the first
 * word too, where its capital may be a name's and not just the sentence's.
 */
export const claims = (words: string, { first = false } = {}): string[] =>
  words.split(' ').flatMap((word, index) => {
    const bare = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (/\p{N}/u.test(bare)) return [bare];
    return (first || index > 0) && /^\p{Lu}/u.test(bare) ? [bare] : [];
  });

/** Whether a figure or a name is in a text as a whole word: "12" isn't in "120". */
export const within = (text: string, claim: string) =>
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])${claim.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}\p{N}])`,
    'u',
  ).test(text);
