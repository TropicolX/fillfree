import type { Card } from './board';

/*
 * The weekly goal's week and count (SPEC 4.11; DESIGN 7, "Next steps, reminders and a weekly
 * goal"). The week starts on the locale's own first day where the browser says it, else Monday,
 * in the device's own time. An application counts in the week it was sent, by fillfree or by the
 * person, whatever stage it's at now.
 */

/** The goals the field takes: a whole number of applications a week, from 1 to 100. */
export const GOAL = { least: 1, most: 100 } as const;

const MONDAY = 1;
const SUNDAY = 7;

interface WeekInfo {
  firstDay: number;
}

/**
 * A locale's week, by either name browsers have given it, typed as maybe missing: TypeScript's lib
 * has the method on every locale, and not every browser fillfree runs in has either.
 */
interface WithWeek {
  getWeekInfo?: () => WeekInfo;
  weekInfo?: WeekInfo;
}

/**
 * The day a week starts on, from 1 (Monday) to 7 (Sunday): the locale's own where the browser
 * says it, else Monday. With no locale, the browser's own language: it's the person's week, not
 * fillfree's words.
 */
export function firstDayOf(locale?: string): number {
  try {
    const named = locale ?? navigator.language;
    const at: WithWeek = new Intl.Locale(named);
    const day = at.getWeekInfo?.().firstDay ?? at.weekInfo?.firstDay;
    return day !== undefined && Number.isInteger(day) && day >= MONDAY && day <= SUNDAY
      ? day
      : MONDAY;
  } catch {
    return MONDAY;
  }
}

/**
 * The week `now` falls in: from the start of its first day to the start of the next week's first
 * day, in the device's own time, so a week with a clock change is still seven days long.
 */
export function weekOf(now: number, firstDay: number): { from: number; to: number } {
  const day = new Date(now);
  // As 1 (Monday) to 7 (Sunday), where `getDay` has Sunday as 0.
  const weekday = day.getDay() === 0 ? SUNDAY : day.getDay();
  const back = (weekday - firstDay + 7) % 7;
  const from = new Date(day.getFullYear(), day.getMonth(), day.getDate() - back);
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
  return { from: from.getTime(), to: to.getTime() };
}

/** The week `now` falls in, day by day, as a head draws it (DESIGN 7, "The week as its days"). */
export interface WeekDays {
  /** How many went each day, from the week's first. */
  sent: readonly number[];
  /** Today's place among them, from 0. */
  today: number;
  /** The day the week starts on, from 1 (Monday) to 7 (Sunday), for each day's name. */
  firstDay: number;
}

/**
 * The applications sent in the week `now` falls in, day by day, each day from its own midnight, so
 * a clock change keeps its day.
 */
export function weekByDay(
  cards: readonly Pick<Card, 'day'>[],
  now: number,
  firstDay: number,
): WeekDays {
  const first = new Date(weekOf(now, firstDay).from);
  // Each day's start, and the next week's after the last.
  const starts = Array.from({ length: 8 }, (_, index) =>
    new Date(first.getFullYear(), first.getMonth(), first.getDate() + index).getTime(),
  );
  const within = (at: number, index: number) =>
    at >= (starts[index] ?? Infinity) && at < (starts[index + 1] ?? -Infinity);
  return {
    sent: Array.from(
      { length: 7 },
      (_, index) => cards.filter(({ day }) => day.sent && within(day.at, index)).length,
    ),
    today: Math.max(
      0,
      starts.findIndex((_, index) => within(now, index)),
    ),
    firstDay,
  };
}

/** How many of the applications were sent in the week `now` falls in. */
export function sentInWeek(
  cards: readonly Pick<Card, 'day'>[],
  now: number,
  firstDay: number,
): number {
  const { from, to } = weekOf(now, firstDay);
  return cards.filter(({ day }) => day.sent && day.at >= from && day.at < to).length;
}

/** The goal as typed, where it's one the field takes: a whole number from 1 to 100. */
export function goalOf(typed: string): number | undefined {
  const words = typed.trim();
  if (!/^\d{1,3}$/u.test(words)) return undefined;
  const goal = Number(words);
  return goal >= GOAL.least && goal <= GOAL.most ? goal : undefined;
}
