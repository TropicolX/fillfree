/** Which way a count moved between two drawings of the same words. */
export type Tick = 'up' | 'down';

/**
 * Words split at their counts, the counts kept: words at even places, counts at odd ones.
 * "Filled 6 of 7 fields." is "Filled ", "6", " of ", "7", " fields.".
 */
export const partsOf = (words: string): string[] => words.split(/(\d+)/);

/**
 * How each count in `after` moved from `before`, in order, where the words round the counts are
 * the same (DESIGN 7, "A count ticks as an answer lands"): undefined for a count that didn't.
 * Reworded, none moved, even where a count is new.
 */
export function ticksBetween(before: string, after: string): (Tick | undefined)[] {
  const was = partsOf(before);
  const now = partsOf(after);
  const reworded =
    was.length !== now.length || now.some((part, at) => at % 2 === 0 && part !== was[at]);
  return now.flatMap((part, at) => {
    if (at % 2 === 0) return [];
    if (reworded) return [undefined];
    const from = Number(was[at]);
    const to = Number(part);
    return [to > from ? 'up' : to < from ? 'down' : undefined];
  });
}
