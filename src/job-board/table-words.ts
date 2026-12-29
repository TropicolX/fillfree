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

/** Says which of a table's jobs have a word that starts with one: 1 at the place of each, or 0. */
export type Saying = (word: string) => ArrayLike<number>;

/** The same of a table by itself, from the words its jobs are found by. */
export const sayingIn =
  ({ jobs }: Pick<TableOf<ArrayLike<number>>, 'jobs'>, words: () => TableWords): Saying =>
  (word) => {
    const { titles, companies } = words();
    const isIt = (one: string) => one.startsWith(word);
    const theirs = textsWith(companies, isIt);
    const has = textsWith(titles, isIt);
    for (let at = 0; at < has.length; at += 1) {
      has[at] = (has[at] ?? 0) | (theirs[jobs.employer[at] ?? 0] ?? 0);
    }
    return has;
  };
