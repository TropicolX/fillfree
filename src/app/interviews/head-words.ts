import { soonWords, timeWords } from '../applications/interview-words';
import type { Listed } from './interviews-read';
import { DOT } from '../../lib/text';

/*
 * What the Interviews head says (DESIGN 7, "The Interviews head"): how many interviews are coming
 * up, the soonest on an application in its card's own words, and otherwise what's waiting or how
 * the calendar is read.
 */

/** How the calendar is read, said where there's nothing else to say. */
export const CALENDAR_READ =
  'fillfree reads your calendar every hour. Interviews with companies on your board show up here.';

/** What a calendar gives, said where there's none and nothing else to say. */
export const NO_CALENDAR = 'Add your calendar’s private link, and interviews show up here.';

/** The line's number: how many are coming up, or "none". */
export function comingWords(coming: number, locale?: string): string {
  return coming === 0 ? 'none' : coming.toLocaleString(locale);
}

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
  locale?: string,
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
    return '1 in your calendar isn’t on your board. Say which application it’s for.';
  if (unplaced > 1)
    return `${unplaced.toLocaleString(locale)} in your calendar aren’t on your board. Say which application each is for.`;
  return calendars === 0 ? NO_CALENDAR : CALENDAR_READ;
}
