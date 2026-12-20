/*
 * The months beside the Interviews list (DESIGN 7, "The month beside the list"): this month, and
 * each after it up to the last interview coming up, three at most, each day marked in the brand's
 * code by what's on it.
 */

/** What a day holds: one over, one coming up on an application, or one on none yet. */
export type DayMark = 'done' | 'coming' | 'needs';

/** An interview as the months mark it: when it starts, and how it's marked. */
export interface Marked {
  at: number;
  mark: DayMark;
}

export interface MonthDay {
  /** Midnight, local time. */
  date: Date;
  mark?: DayMark;
  today: boolean;
}

export interface Month {
  /** The 1st, local time. */
  first: Date;
  /** How many of the week's days come before the 1st, from the week's first day. */
  lead: number;
  days: readonly MonthDay[];
}

/** The most months shown, one under the other. */
export const MONTHS_MOST = 3;

/** Of two marks on a day, the one shown: what needs them, then what's to come, then what's done. */
const RANK: Readonly<Record<DayMark, number>> = { needs: 3, coming: 2, done: 1 };

const dayKey = (date: Date) =>
  `${String(date.getFullYear())}-${String(date.getMonth())}-${String(date.getDate())}`;

/** The day of the week, from 1 (Monday) to 7 (Sunday). */
const weekday = (date: Date) => date.getDay() || 7;

/**
 * This month and each after it up to the last interview still to come, at most `MONTHS_MOST`,
 * each with its days and their marks, in weeks that start on `firstDay` (1 for Monday, 7 for
 * Sunday).
 */
export function monthsOf(marked: readonly Marked[], now: number, firstDay: number): Month[] {
  const today = new Date(now);
  const shown = new Map<string, DayMark>();
  for (const { at, mark } of marked) {
    const key = dayKey(new Date(at));
    const there = shown.get(key);
    if (there === undefined || RANK[mark] > RANK[there]) shown.set(key, mark);
  }
  const last = Math.max(
    now,
    ...marked.filter(({ at, mark }) => mark !== 'done' && at > now).map(({ at }) => at),
  );
  const end = new Date(last);
  const count = Math.min(
    MONTHS_MOST,
    (end.getFullYear() - today.getFullYear()) * 12 + end.getMonth() - today.getMonth() + 1,
  );
  return Array.from({ length: count }, (_, step) => {
    const first = new Date(today.getFullYear(), today.getMonth() + step, 1);
    const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const days = Array.from({ length }, (__, at) => {
      const date = new Date(first.getFullYear(), first.getMonth(), at + 1);
      const mark = shown.get(dayKey(date));
      return {
        date,
        ...(mark === undefined ? {} : { mark }),
        today: dayKey(date) === dayKey(today),
      };
    });
    return { first, lead: (weekday(first) - firstDay + 7) % 7, days };
  });
}
