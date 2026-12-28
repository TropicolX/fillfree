import type { PostingAsks } from '../jobs/fit/asks';
import { wordShares } from '../jobs/fit/shares';

/*
 * What a job's posting asks, as the board keeps it. The board counts the words a posting asks for,
 * and says none of the phrases they're in, which were nine tenths of all that's kept of a job. So
 * it's the words alone, with what each earns of the job's fit (`jobs/fit/shares.ts`).
 */

export interface JobAsks extends Omit<PostingAsks, 'title' | 'terms'> {
  /** A line for each share: that, and the words that earn it, a space apart. */
  words: string;
}

/** What the board keeps of what a posting asks. */
export function keptOf({ years, degree, languages, terms }: PostingAsks): JobAsks {
  const byShare = Map.groupBy(wordShares({ terms }), ([, share]) => share);
  const lines = [...byShare].map(([share, its]) =>
    [String(share), ...its.map(([word]) => word)].join(' '),
  );
  return {
    ...(years !== undefined && { years }),
    ...(degree !== undefined && { degree }),
    languages,
    words: lines.join('\n'),
  };
}

/** What each word a job asks for earns, also of one kept with all its phrases, as they were before. */
export function sharesOf(asks: JobAsks | PostingAsks | undefined): Map<string, number> {
  if (asks === undefined) return new Map();
  if ('terms' in asks) return wordShares(asks);
  return new Map(
    asks.words.split('\n').flatMap((line) => {
      const [share, ...words] = line.split(' ');
      return words.map((word) => [word, Number(share)] as const);
    }),
  );
}
