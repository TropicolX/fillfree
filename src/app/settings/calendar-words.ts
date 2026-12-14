/* Settings' "Calendars" words (DESIGN 7, "Interviews"), kept apart so its tests read the same. */

export const CALENDARS_LEAD =
  'Paste your calendar’s private address, and interviews in it show up on their applications. fillfree only reads it.';
export const ADDRESS_LABEL = 'Private address';
export const ADDRESS_HELP =
  'In Google Calendar: Settings, your calendar, then “Secret address in iCal format”. In Outlook: Settings, Calendar, Shared calendars, publish it with “Can view titles and locations”, then its ICS link.';
export const ADD_CALENDAR = 'Add calendar';
export const READING = 'Reading it…';
export const REMOVED = 'Calendar removed.';
/** Undo, once five calendars are added again: no code, as nothing went wrong. */
export const STAYS_REMOVED = 'Five calendars are added already, so it stays removed.';
/** Lines asking them to change what they typed, or saying what's left to do: no code. */
export const NOT_AN_ADDRESS = 'Paste the address itself. It starts with https.';
export const ALREADY_ADDED = 'That calendar is added already.';
export const AT_MOST = 'Remove one to add another.';
/** A calendar restored from a backup, whose address, as a key does, stays where it was added. */
export const ADDRESS_ELSEWHERE =
  'Its address stays on the device it was added on. Remove it, then add it here.';
/** A calendar whose site's OK was taken back in the browser's settings, asked for again. */
export const allowAgain = (site: string) => `Allow fillfree on ${site} to read it again?`;
export const ALLOW = 'Allow';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const count = (n: number, unit: string) => `${String(n)} ${unit}${n === 1 ? '' : 's'}`;

/** When a calendar was last read, as its row says it: "Read 5 minutes ago". */
export function readWords(readAt: number | undefined, now: number): string {
  if (readAt === undefined) return 'Not read yet';
  const ago = Math.max(0, now - readAt);
  if (ago < MINUTE) return 'Read just now';
  if (ago < HOUR) return `Read ${count(Math.floor(ago / MINUTE), 'minute')} ago`;
  if (ago < DAY) return `Read ${count(Math.floor(ago / HOUR), 'hour')} ago`;
  return `Read ${count(Math.floor(ago / DAY), 'day')} ago`;
}

/**
 * What adding a calendar found: "Added. 2 interviews found.", or "Added." alone where its
 * interviews couldn't be kept, as the next read finds them.
 */
export function addedWords(found: number | undefined): string {
  if (found === undefined) return 'Added.';
  return found === 0
    ? 'Added. No interviews in it yet.'
    : `Added. ${count(found, 'interview')} found.`;
}
