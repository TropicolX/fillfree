import { oneLine } from '../../agent/view';
import type { Notice } from '../panel/agent-notice';
import { applicationWords, type DueStep } from './due-steps';
import { dayOf } from './next-steps';
import { figure } from '../../lib/written-in';

/*
 * The reminder of the next steps due on a day (SPEC 4.11; DESIGN 7, "Next steps, reminders and a
 * weekly goal"): one notification, at 9:00 in the device's own time or once fillfree is first
 * awake after that on the day, saying what's due that day, and pressed, opening where it's done.
 */

/** The hour a day's reminder goes, in the device's own time. */
export const REMIND_AT = 9;

/** The longest a step's words or an application's name is in a notification, in characters. */
const LONGEST = 60;

const cut = (words: string) => {
  const line = oneLine(words);
  return line.length > LONGEST ? `${line.slice(0, LONGEST - 1).trimEnd()}…` : line;
};

/** Where a reminder takes the person, pressed: the one step's application, or the list of all. */
export type Opens = { application: string } | 'next-steps';

export interface Reminder extends Notice {
  opens: Opens;
}

/** The steps of `due` due on the day of `now`, in its order. */
export const dueOn = (due: readonly DueStep[], now: number): DueStep[] =>
  due.filter(({ step }) => step.due === dayOf(now));

/**
 * The day's reminder of `due`, the steps due that day, the first first: one says the step and
 * its application, more say how many and the first two. None with none due.
 */
export function reminderOf(due: readonly DueStep[]): Reminder | undefined {
  const [first, second] = due;
  if (first === undefined) return undefined;
  if (second === undefined) {
    return {
      title: `Due today: ${cut(first.step.words)}`,
      message: cut(applicationWords(first.application)),
      opens: { application: first.application.id },
    };
  }
  const more = due.length - 2;
  const two = `${cut(first.step.words)}${more === 0 ? ' and ' : ', '}${cut(second.step.words)}`;
  return {
    title: `${figure(due.length)} next steps due today`,
    message: more === 0 ? two : `${two} and ${figure(more)} more`,
    opens: 'next-steps',
  };
}

/** Whether a day's reminder is due by `now`: 9:00 that day or after. */
export const remindedBy = (now: number): boolean => new Date(now).getHours() >= REMIND_AT;

/** When the next day's reminder is due after `now`: 9:00 today before then, else 9:00 tomorrow. */
export function nextReminderAt(now: number): number {
  const day = new Date(now);
  const today = new Date(day.getFullYear(), day.getMonth(), day.getDate(), REMIND_AT);
  if (today.getTime() > now) return today.getTime();
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, REMIND_AT).getTime();
}
