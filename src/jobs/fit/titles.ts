import { type ManyWords, manyWords } from '../many-words';
import { titleWords } from './asks';

/**
 * The main words of many titles, read once for all the times those are measured against a profile:
 * finding them takes longer than all the rest of a job's fit. One that says only a level, such as
 * "Senior", has none.
 */
export const manyTitles = (titles: readonly string[]): ManyWords => manyWords(titles, titleWords);

/** How much of each title the closest of someone's has, 0 to 1: NaN for one with no main words. */
export function sharesOfEach(
  { words, counts, places }: ManyWords,
  theirs: readonly ReadonlySet<string>[],
): Float64Array {
  /** 1 for each word that's in each of theirs, and in any. */
  const isIn = theirs.map((title) => Uint8Array.from(words, (word) => Number(title.has(word))));
  const isInAny = Uint8Array.from(words, (_, at) => Number(isIn.some((its) => its[at] === 1)));
  const shares = new Float64Array(counts.length);
  let from = 0;
  for (let at = 0; at < counts.length; at += 1) {
    const count = counts[at] ?? 0;
    const to = from + count;
    let most = 0;
    let has = 0;
    for (let its = from; its < to; its += 1) has += isInAny[places[its] ?? 0] ?? 0;
    // Most titles have no word of theirs.
    for (const one of has > 0 ? isIn : []) {
      let shared = 0;
      for (let its = from; its < to; its += 1) shared += one[places[its] ?? 0] ?? 0;
      if (shared > most) most = shared;
    }
    shares[at] = most / count;
    from = to;
  }
  return shares;
}
