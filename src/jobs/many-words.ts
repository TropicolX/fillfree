/*
 * The words of many texts, such as every job's title, read once for all the times they're gone
 * through: finding them takes far longer than going through them, and each is only a number here.
 */

/** Many texts' words, in their order. */
export interface ManyWords {
  /** Every word there is among them, once. */
  words: readonly string[];
  /** How many each text has. */
  counts: ArrayLike<number>;
  /** Their places in `words`, one text's after another's. */
  places: ArrayLike<number>;
}

export function manyWords<Text>(
  texts: readonly Text[],
  wordsOf: (text: Text) => readonly string[],
): ManyWords {
  const known = new Map<string, number>();
  const counts: number[] = [];
  const places: number[] = [];
  for (const text of texts) {
    const its = wordsOf(text);
    counts.push(its.length);
    for (const word of its) {
      const place = known.get(word) ?? known.size;
      known.set(word, place);
      places.push(place);
    }
  }
  return { words: [...known.keys()], counts, places };
}

/** The bits that `bitsOf` gives of each word, together for each of the texts: 0 for one with none. */
export function textsWith(
  { words, counts, places }: ManyWords,
  bitsOf: (word: string) => number,
): Uint16Array {
  const bits = Uint16Array.from(words, bitsOf);
  const has = new Uint16Array(counts.length);
  let its = 0;
  for (let at = 0; at < has.length; at += 1) {
    const to = its + (counts[at] ?? 0);
    let all = 0;
    for (; its < to; its += 1) all |= bits[places[its] ?? 0] ?? 0;
    has[at] = all;
  }
  return has;
}
