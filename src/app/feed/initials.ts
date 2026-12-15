/** Each letter as it's seen, an accent with its letter. */
const LETTERS = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** A letter or a digit, with any accents on it. */
const SPOKEN = /^[\p{L}\p{N}]/u;

/**
 * A company's initials for its tile in the feed, where there's no logo: the first letter of
 * each of its first two words, so "Harbour Ferries" is "HF" and "Harbourline" is "H". A word
 * of no letters ("&") is passed over, and leading marks ("(The)") are skipped. Empty where the
 * name has no letter at all.
 */
export function initialsOf(company: string): string {
  const firsts: string[] = [];
  for (const word of company.split(/\s+/u)) {
    for (const { segment } of LETTERS.segment(word)) {
      if (SPOKEN.test(segment)) {
        firsts.push(segment.toLocaleUpperCase());
        break;
      }
    }
    if (firsts.length === 2) break;
  }
  return firsts.join('');
}
