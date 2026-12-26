import { useState } from 'react';
import { EVERYWHERE } from '../../job-board/places';
import { tickedNow } from './board-places';

/**
 * Ticks places as a list or chips of them say, whose keys are what's ticked after a press.
 * Everywhere is ticked alone, and gives back what it took the place of as it's unticked, so a press
 * of it costs no choices.
 */
export function useTicks(
  ticked: readonly string[],
  onTicked: (places: readonly string[]) => void,
): (keys: Iterable<unknown>) => void {
  const [before, setBefore] = useState<readonly string[]>([]);
  return (keys) => {
    const now = tickedNow(ticked, [...keys].map(String));
    if (now.includes(EVERYWHERE)) setBefore(ticked);
    onTicked(ticked.includes(EVERYWHERE) && now.length === 0 ? before : now);
  };
}
