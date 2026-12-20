import type { Step } from '../../tracker/record';
import { shortDay } from '../short-day';

/*
 * An application's next steps as its page lists them: what's left first, those with a day by it,
 * then those with none, newest first; then what's done, the latest done first.
 */

/** The most a step's words hold, as the record keeps them. */
export const WORDS_MOST = 500;

/** Its steps in the order they're shown: what's left, and what's done. */
export interface Listed {
  todo: Step[];
  done: Step[];
}

export function listOf(steps: readonly Step[]): Listed {
  const todo = steps
    .filter(({ doneAt }) => doneAt === undefined)
    .sort((a, b) => {
      if (a.due !== undefined && b.due !== undefined) {
        return a.due.localeCompare(b.due) || a.at - b.at;
      }
      if (a.due !== undefined) return -1;
      if (b.due !== undefined) return 1;
      return b.at - a.at;
    });
  const done = steps
    .filter(({ doneAt }) => doneAt !== undefined)
    .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  return { todo, done };
}

/** A day as a date field gives it ("2026-12-18"), from a moment, in the device's own time. */
export function dayOf(at: number): string {
  const day = new Date(at);
  const two = (part: number) => String(part).padStart(2, '0');
  return `${String(day.getFullYear())}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/** The start of a day a date field gave, in the device's own time. */
const startOf = (day: string): number => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date).getTime();
};

/**
 * When a step is due: "Due 18 Dec", "Due today" or "Due tomorrow" on those days, as an interview
 * beside it says "Tomorrow", or past that day and not done, "Overdue since 18 Dec"; and whether
 * it's due by today and not done, the next thing to do. Nothing for one with no day.
 */
export function dueOf(
  { due, doneAt }: Pick<Step, 'due' | 'doneAt'>,
  now: number,
  locale?: string,
): { words: string; overdue: boolean; byToday: boolean } | undefined {
  if (due === undefined) return undefined;
  const today = dayOf(now);
  const next = new Date(startOf(today));
  next.setDate(next.getDate() + 1);
  const tomorrow = dayOf(next.getTime());
  const day =
    due === today ? 'today' : due === tomorrow ? 'tomorrow' : shortDay(startOf(due), now, locale);
  const overdue = doneAt === undefined && due < today;
  return {
    words: `${overdue ? 'Overdue since' : 'Due'} ${day}`,
    overdue,
    byToday: doneAt === undefined && due <= today,
  };
}
