import type { Scorer } from '../jobs/fit/score';
import type { BoardTable } from './table';

/**
 * The fit of each of a table's jobs, by its place there: its score and one more, or 0 where it has
 * none. `earned` is what the profile's words earn of each, by the index of words (`addEarned`).
 */
export function tableFits(
  { length, asksAt }: BoardTable,
  { score }: Scorer,
  earned: Uint32Array,
): Uint8Array {
  return Uint8Array.from({ length }, (_, at) => {
    const asks = asksAt(at);
    const its = asks && score(asks, earned[at] ?? 0);
    return its === undefined ? 0 : its + 1;
  });
}
