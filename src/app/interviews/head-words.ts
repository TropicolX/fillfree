import { soonWords, timeWords } from '../applications/interview-words';
import type { Listed } from './interviews-read';
import { DOT } from '../../lib/text';
import { writtenIn } from '../../lib/written-in';

/*
 * What the Interviews head says (DESIGN 7, "The Interviews head"): how many interviews are coming
 * up, else how many of the last 30 days' the page shows are done; the soonest on an application in
 * its card's own words, and otherwise what's waiting or how the calendar is read.
 */

/** How many days back "Past" goes, as far as a calendar's read does. */
export const PAST_DAYS = 30;

/** How the calendar is read, said where there's nothing else to say. */
export const CALENDAR_READ =
  'Every hour, fillfree reads your calendar. Interviews with companies on your board show up here.';

/** What a calendar gives, and the way without one, said where there's nothing else to say. */
export const NO_CALENDAR =
  'Add your calendar’s private link and interviews show up here, or add one yourself.';

/**
 * The line: how many are coming up ("2 coming up."), else how many the page shows from the last
 * days, done ("3 done."), so it never says none while the page has some. Its number first, for the
 * highlighter, then its words.
 */
export function lineOf(
  coming: number,
  done: number,
  locale = writtenIn(),
): { number: string; words: string } {
  return coming > 0
    ? { number: coming.toLocaleString(locale), words: 'coming up.' }
    : { number: done.toLocaleString(locale), words: 'done.' };
}

/** What the sentence says first where the line counts those done: when they were. */
export const DONE_WHEN = `In the last ${String(PAST_DAYS)} days.`;

/** What waits besides the next one. */
export interface Waiting {
  /** How many "Not on your board" shows. */
  unplaced: number;
  /** How many of those aren't over yet, as the line counts them. */
  unplacedComing: number;
  /** How many calendars are added. */
  calendars: number;
}

/**
 * The sentence: the soonest on an application, with when it is as its card says it ("Next: Fleet
 * Planner at Northwind Freight. Tomorrow · Wed 16 Dec, 14:00 to 14:45."), then how many more
 * coming up aren't on the board, so the line's count adds up with "Coming up" under it; with none,
 * how many found in the calendar aren't on the board yet; else how the calendar is read, or, with
 * no calendar, what one gives.
 */
export function headSentence(
  next: Listed | undefined,
  { unplaced, unplacedComing, calendars }: Waiting,
  now: number,
  locale = writtenIn(),
): string {
  if (next !== undefined) {
    const { interview, application } = next;
    const company = application.company?.trim() ?? '';
    const soon = soonWords(interview.start, now);
    const more =
      unplacedComing === 0
        ? ''
        : unplacedComing === 1
          ? ' 1 more isn’t on your board yet.'
          : ` ${unplacedComing.toLocaleString(locale)} more aren’t on your board yet.`;
    // The dot stays with the words before it, so no line starts with it.
    const when = `${soon === undefined ? '' : `${soon}${DOT}`}${timeWords(interview.start, interview.end, now, locale)}`;
    return `Next: ${application.title}${company === '' ? '' : ` at ${company}`}. ${when}.${more}`;
  }
  if (unplaced === 1)
    return '1 in your calendar isn’t on your board. Add it, or choose its application.';
  if (unplaced > 1)
    return `${unplaced.toLocaleString(locale)} in your calendar aren’t on your board. Add each, or choose its application.`;
  return calendars === 0 ? NO_CALENDAR : CALENDAR_READ;
}
