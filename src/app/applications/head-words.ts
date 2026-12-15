import type { Card } from './board';
import { dueAcross } from './due-steps';
import { dueOf } from './next-steps';

/*
 * What the Applications head says (DESIGN 7, "The Applications head"): the week's sent
 * applications as its line, against the weekly goal where there's one, and the soonest next step
 * as its sentence, else what's counted.
 */

/** The most characters of a step's words the sentence takes: a line, not a paragraph. */
const STEP_LONGEST = 80;

/**
 * The line's words on the highlighter: the week's sent applications against the goal where
 * there's one ("4 of 10"), else on their own ("4", or "none").
 */
export function sentWords(sent: number, goal: number | null, locale?: string): string {
  if (goal !== null) return `${sent.toLocaleString(locale)} of ${goal.toLocaleString(locale)}`;
  return sent === 0 ? 'none' : sent.toLocaleString(locale);
}

/** A step's words to fit the sentence: cut at a word with "…", and with no stop of their own. */
function stepWords(words: string): string {
  const one = words.trim().replace(/\s+/g, ' ').replace(/\.+$/, '');
  return one.length <= STEP_LONGEST
    ? one
    : `${one.slice(0, STEP_LONGEST - 1).replace(/\s+\S*$/, '')}…`;
}

/** The name of the week's first day, from 1 (Monday) to 7 (Sunday): "Monday". */
export function dayName(firstDay: number, locale?: string): string {
  // 1 January 2024 was a Monday, so the first week of that January has each day in its place.
  return new Date(2024, 0, firstDay).toLocaleDateString(locale, { weekday: 'long' });
}

/**
 * The head's sentence: the soonest next step with a day, as its row says the day ("Next: Follow
 * up about the role. Due Dec 15."), else what the line counts; "Goal met." first once the week's
 * goal is.
 */
export function nextWords(
  cards: readonly Card[],
  now: number,
  firstDay: number,
  met: boolean,
  locale?: string,
): string {
  const first = met ? 'Goal met. ' : '';
  const [soonest] = dueAcross(cards);
  const day = soonest === undefined ? undefined : dueOf(soonest.step, now, locale);
  if (soonest === undefined || day === undefined)
    return `${first}Counted from ${dayName(firstDay, locale)}, sent by fillfree or by you.`;
  const words = stepWords(soonest.step.words);
  // A step that ends in its own mark, or cut with "…", takes no stop after it.
  return `${first}Next: ${words}${/[…?!]$/u.test(words) ? '' : '.'} ${day.words}.`;
}
