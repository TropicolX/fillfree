import { useState, useSyncExternalStore } from 'react';
import type { Card } from '../applications/board';
import { sentSoFar } from '../applications/head-words';
import { firstDayOf, sentInWeek, weekByDay, type WeekDays } from '../applications/weekly-goal';
import { useKeptGoal, type GoalServices } from '../applications/WeeklyGoal';
import type { Live } from '../live';

/** The week the Jobs head counts: how many went, of how many ever, and any weekly goal. */
export interface Week {
  sent: number;
  /** How many were ever sent. */
  total: number;
  goal: number | null;
  /** The week day by day, drawn where there's no goal. */
  days?: WeekDays | undefined;
}

const NO_BOARD: Live<undefined> = {
  subscribe: () => () => undefined,
  value: () => undefined,
};

/**
 * This week's sent applications, as the Applications head counts them, and the weekly goal, read
 * for the Jobs head (DESIGN 7, "A head says how far you've come"): nothing until both are read, or
 * where the applications can't be. Where the goal can't be read, the week is counted on its own.
 */
export function useWeek(
  board: Live<readonly Card[] | 'unread' | undefined> | undefined,
  goals: GoalServices | undefined,
): Week | undefined {
  const read = board ?? NO_BOARD;
  const cards = useSyncExternalStore(read.subscribe, read.value);
  const { goal } = useKeptGoal(goals?.read);
  const [[now, firstDay]] = useState(() => [Date.now(), firstDayOf()] as const);
  if (cards === undefined || cards === 'unread' || goal === undefined) return undefined;
  return {
    sent: sentInWeek(cards, now, firstDay),
    total: sentSoFar(cards),
    goal: typeof goal === 'number' ? goal : null,
    days: weekByDay(cards, now, firstDay),
  };
}
