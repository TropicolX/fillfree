import { tellingWords, type PostingAsks, type Term } from './asks';

/*
 * What each word a posting asks for earns of its fit (`fit.ts`). A word earns the same wherever it's
 * read: in the posting, or in the job board's index of words, which can say only which jobs ask for
 * one.
 */

/** How finely a term's weight is shared: into whole numbers, so any order adds up to the same. */
const SHARES = 24;

/** What each of a term's words earns: its weight shared evenly over them. */
export const shareOf = ({ weight }: Pick<Term, 'weight'>, words: number): number =>
  Math.round((weight * SHARES) / words);

/** The terms a fit counts: those a posting asks for, where it says what it asks, else all of them. */
export function countedTerms(terms: readonly Term[]): readonly Term[] {
  return terms.some(({ asked }) => asked) ? terms.filter(({ asked }) => asked) : terms;
}

/** What some words earn together. */
export const earnedInAll = (shares: ReadonlyMap<string, number>): number =>
  [...shares.values()].reduce((sum, share) => sum + share, 0);

/** What each word a posting asks for earns, a word in several terms once for them all. */
export function wordShares({ terms }: Pick<PostingAsks, 'terms'>): Map<string, number> {
  const shares = new Map<string, number>();
  for (const term of countedTerms(terms)) {
    const words = tellingWords(term.key);
    const share = shareOf(term, words.length);
    for (const word of words) shares.set(word, (shares.get(word) ?? 0) + share);
  }
  return shares;
}
