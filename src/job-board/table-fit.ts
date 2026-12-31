import type { Scorer } from '../jobs/fit/score';
import { manyTitles } from '../jobs/fit/titles';
import type { ManyWords } from '../jobs/many-words';
import { once } from '../lib/once';
import { needsIn, type TableOf } from './table';
import { saidByTitles } from './table-levels';
import { titleNumbers } from './table-same';
import { type TableWords, wordsIn } from './table-words';

/**
 * A table with what's read of its texts: its titles' main words, what they say of the jobs' levels
 * and which are the same, and the words its jobs are found by.
 */
export interface TitledTable {
  table: TableOf<ArrayLike<number>>;
  titles: ManyWords;
  words: () => TableWords;
  levels: () => Uint8Array;
  titleNumbers: () => Uint32Array;
}

/** Reads the words of a table's texts, which takes longer than all the rest that's read of it. */
export const withTitles = (table: TitledTable['table']): TitledTable => ({
  table,
  titles: manyTitles(table.jobs.title),
  words: wordsIn(table),
  levels: once(() => saidByTitles(table.jobs.title)),
  titleNumbers: once(() => titleNumbers(table.jobs.title)),
});

/**
 * The fit of each of a table's jobs, by its place there: its score and one more, or 0 where it has
 * none. `earned` is what the profile's words earn of each, by the index of words (`addEarned`).
 */
export function tableFits(
  { table, titles }: TitledTable,
  { titled, met, score }: Scorer,
  earned: Uint32Array,
): Uint8Array {
  const shares = titled(titles);
  const needs = needsIn(table);
  const has = needs.each.map(met);
  const fits = new Uint8Array(needs.of.length);
  for (let at = 0; at < fits.length; at += 1) {
    const asked = table.jobs.asked[at] ?? 0;
    const its = has[needs.of[at] ?? 0];
    const share = shares[at] ?? NaN;
    // Its posting wasn't read.
    if (asked === 0 || its === undefined) continue;
    const title = Number.isNaN(share) ? undefined : share;
    const fit = score({
      ...{ total: asked - 1, earned: earned[at] ?? 0, title },
      ...{ asked: its.asked, met: its.met, speaks: its.speaks },
    });
    if (fit !== undefined) fits[at] = fit + 1;
  }
  return fits;
}
