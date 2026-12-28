import type { Scorer } from '../jobs/fit/score';
import { type ManyTitles, manyTitles } from '../jobs/fit/titles';
import { needsIn, type TableOf } from './table';

/** A table, and its titles' main words. */
export interface TitledTable {
  table: TableOf<ArrayLike<number>>;
  titles: ManyTitles;
}

/** Reads the main words of a table's titles, which takes longer than all the rest of its fits. */
export const withTitles = (table: TitledTable['table']): TitledTable => ({
  table,
  titles: manyTitles(table.jobs.title),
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
