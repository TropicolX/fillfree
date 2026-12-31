import { plainWords } from '../engine/fit';
import { type ManyWords, manyWords, textsWith } from '../jobs/many-words';
import { once } from '../lib/once';
import type { TableOf } from './table';

/** Every word that a table's jobs are found by: their titles', and their employers' names'. */
export interface TableWords {
  titles: ManyWords;
  companies: ManyWords;
}

export const wordsOfEach = (
  titles: readonly string[],
  companies: readonly string[],
): TableWords => ({
  titles: manyWords(titles, plainWords),
  companies: manyWords(companies, plainWords),
});

/** The words a table's jobs are found by, read the first time they're asked for. */
export const wordsIn = ({
  employers,
  jobs,
}: Pick<TableOf<ArrayLike<number>>, 'employers' | 'jobs'>): (() => TableWords) =>
  once(() =>
    wordsOfEach(
      jobs.title,
      employers.map((employer) => employer?.company ?? ''),
    ),
  );

/** How many words are looked for at once, a bit for each. */
export const WORDS_AT_ONCE = 16;
/**
 * Says which of a few words each of a table's jobs has one that starts with, by its place: the first
 * is 1, the second 2, the third 4, and so on, added up. So they're all found in one go through the
 * jobs' words, which takes as long for one. With `isWhole`, which of them each has as they are.
 */
export type Saying = (words: readonly string[], isWhole?: boolean) => ArrayLike<number>;

/** The same of a table by itself, from the words its jobs are found by. */
export const sayingIn =
  ({ jobs }: Pick<TableOf<ArrayLike<number>>, 'jobs'>, words: () => TableWords): Saying =>
  (some, isWhole = false) => {
    const { titles, companies } = words();
    const bitsOf = (word: string) => {
      let bits = 0;
      for (let at = 0; at < some.length; at += 1) {
        if (isWhole ? word === some[at] : word.startsWith(some[at] ?? '')) bits |= 1 << at;
      }
      return bits;
    };
    const theirs = textsWith(companies, bitsOf);
    const has = textsWith(titles, bitsOf);
    for (let at = 0; at < has.length; at += 1) {
      has[at] = (has[at] ?? 0) | (theirs[jobs.employer[at] ?? 0] ?? 0);
    }
    return has;
  };
