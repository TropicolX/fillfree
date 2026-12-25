/*
 * The weeks beside the Interviews list (DESIGN 7, "What's next leads: Interviews and an
 * application"): from this one to the week of the last interview still to come, two at least and
 * six at most, each day marked in the brand's code by what's on it.
 */

/** What a day holds: one over, one coming up on an application, or one on none yet. */
export type DayMark = 'done' | 'coming' | 'needs';

/** An interview as the weeks mark it: when it starts, and how it's marked. */
export interface Marked {
  at: number;
  mark: DayMark;
}

export interface WeekDay {
  /** Midnight, local time. */
  date: Date;
  mark?: DayMark;
  today: boolean;
  /** Before today. */
  over: boolean;
}

export interface Weeks {
  first: Date;
  last: Date;
  /** Every day of them, from the week's first. */
  days: readonly WeekDay[];
  /** The marks on their days, for the key. */
  marks: ReadonlySet<DayMark>;
}

/** The fewest weeks shown, so there's always one ahead, and the most. */
const WEEKS_LEAST = 2;
const WEEKS_MOST = 6;

const DAY = 86_400_000;

/** Of two marks on a day, the one shown: what needs them, then what's to come, then what's done. */
const RANK: Readonly<Record<DayMark, number>> = { needs: 3, coming: 2, done: 1 };

/** The day so many after `date`'s, at midnight, local time. */
const dayAfter = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** The day of the week, from 1 (Monday) to 7 (Sunday). */
const weekday = (date: Date) => date.getDay() || 7;

/**
 * The weeks, starting on `firstDay` (1 for Monday, 7 for Sunday); none where nothing is on any of
 * their days.
 */
export function weeksOf(
  marked: readonly Marked[],
  now: number,
  firstDay: number,
): Weeks | undefined {
  const today = dayAfter(new Date(now), 0);
  const first = dayAfter(today, -((weekday(today) - firstDay + 7) % 7));
  const shown = new Map<number, DayMark>();
  for (const { at, mark } of marked) {
    const key = dayAfter(new Date(at), 0).getTime();
    const there = shown.get(key);
    if (there === undefined || RANK[mark] > RANK[there]) shown.set(key, mark);
  }
  const lastAt = Math.max(now, ...marked.flatMap(({ at, mark }) => (mark === 'done' ? [] : at)));
  // Rounded, as a day the clocks change on is an hour short or long.
  const ahead = Math.round((dayAfter(new Date(lastAt), 0).getTime() - first.getTime()) / DAY);
  const count = Math.min(WEEKS_MOST, Math.max(WEEKS_LEAST, Math.floor(ahead / 7) + 1));
  const days = Array.from({ length: count * 7 }, (_, step): WeekDay => {
    const date = dayAfter(first, step);
    const mark = shown.get(date.getTime());
    return {
      date,
      ...(mark === undefined ? {} : { mark }),
      today: date.getTime() === today.getTime(),
      over: date < today,
    };
  });
  const marks = new Set(days.flatMap(({ mark }) => mark ?? []));
  if (marks.size === 0) return undefined;
  return { first, last: dayAfter(first, count * 7 - 1), days, marks };
}
