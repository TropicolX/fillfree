import { useMemo, useSyncExternalStore } from 'react';
import { type Card, sentByJob } from '../applications/board';
import type { Live } from '../live';

const NO_BOARD: Live<undefined> = {
  subscribe: () => () => undefined,
  value: () => undefined,
};

const NONE: ReadonlyMap<string, Card> = new Map();

/**
 * Each feed job's application that has gone, by the job's ID, read from the board as it changes,
 * so a move there in any tab shows at once. None until the board's read, or where it can't be:
 * every job then keeps its ways.
 */
export function useSent(
  board: Live<readonly Card[] | 'unread' | undefined> | undefined,
): ReadonlyMap<string, Card> {
  const read = board ?? NO_BOARD;
  const cards = useSyncExternalStore(read.subscribe, read.value);
  return useMemo(
    () => (cards === undefined || cards === 'unread' ? NONE : sentByJob(cards)),
    [cards],
  );
}
