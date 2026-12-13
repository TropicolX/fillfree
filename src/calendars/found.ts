import type { ApplicationRecord } from '../tracker/record';
import type { CalendarEvent, CalendarRead } from './ical';
import type { KeptInterview } from './kept-interviews';

/*
 * Which application a calendar's event is an interview for (SPEC 4.12; DESIGN 7, "Interviews"),
 * found by code alone: one past Saved where one of its contacts is in the event, by email; else
 * one whose company the event names, as whole words. Where two fit, the one whose job title it
 * names, else the one moved last. One that names none but whose title says it's an interview is
 * kept with no application, for "Not on your board". Nothing of the calendar goes to any AI.
 */

/** What of an application finding its interviews reads. */
export type Matched = Pick<
  ApplicationRecord,
  'id' | 'title' | 'company' | 'stage' | 'contacts' | 'moves' | 'createdAt'
>;

/**
 * Endings a company's legal name has that an event's words leave out: "Harbourline Ltd" is
 * "Harbourline" in "Interview with Harbourline".
 */
const LEGAL_ENDINGS =
  /(?:[\s,]+(?:ltd|limited|inc|incorporated|llc|l\.l\.c|plc|gmbh|ag|corp|corporation|co|company|s\.?a|b\.?v|n\.?v|pty|ab|oy|as|asa|aps|sarl|sas|s\.?p\.?a|s\.?r\.?l|k\.?k)\.?)+$/iu;

/** The shortest name worth looking for: one letter would be found in any event. */
const SHORTEST = 2;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Whether `text` names `name` as whole words, case aside, its legal ending aside. */
export function names(text: string, name: string): boolean {
  const core = name.trim().replace(LEGAL_ENDINGS, '').trim();
  if (core.length < SHORTEST) return false;
  const words = core.split(/\s+/u).map(escaped).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${words}(?![\\p{L}\\p{N}])`, 'iu').test(text);
}

/** When an application was last moved on the board, or kept where it never was. */
const movedAt = ({ moves, createdAt }: Matched) => moves.at(-1)?.at ?? createdAt;

/** The one of several that fit: whose job title the event names, else the one moved last. */
function pick<T extends Matched>(fits: readonly T[], words: string): T | undefined {
  const titled = fits.filter(({ title }) => names(words, title));
  const among = titled.length > 0 ? titled : fits;
  return among.reduce<T | undefined>(
    (best, each) => (best === undefined || movedAt(each) > movedAt(best) ? each : best),
    undefined,
  );
}

/**
 * The application an event is an interview for, if any. `own` is the person's own email
 * addresses, as they're in every event of their calendar.
 */
export function interviewFor<T extends Matched>(
  event: CalendarEvent,
  applications: readonly T[],
  own: ReadonlySet<string>,
): T | undefined {
  const live = applications.filter(({ stage }) => stage !== 'saved');
  const emails = new Set(
    event.people.map(({ email }) => email.toLowerCase()).filter((email) => !own.has(email)),
  );
  const words = [event.title, event.place, event.notes].join('\n');
  const byContact = live.filter(({ contacts }) =>
    contacts.some(({ email }) => email !== undefined && emails.has(email.toLowerCase())),
  );
  if (byContact.length > 0) return pick(byContact, words);
  return pick(
    live.filter(({ company }) => company !== undefined && names(words, company)),
    words,
  );
}

/**
 * Words an event's title says it's an interview with, as whole words, case aside. Only its title:
 * a call's invite fills its notes with "share your screen".
 */
const SAYS_ONE =
  /(?<![\p{L}\p{N}])(?:interview|screen|screening|onsite|panel|assessment)(?![\p{L}\p{N}])/iu;

/** Whether an event's title says it's an interview. */
export const saysInterview = (title: string): boolean => SAYS_ONE.test(title);

/** The most people kept of one interview: a panel is a few, an all-hands isn't an interview. */
const MOST_PEOPLE = 100;

/**
 * The interviews in what a calendar says, each with its application where one fits, as they're
 * kept: only what a card shows. `own` is the person's own email addresses, left out of who's in
 * each.
 */
export function interviewsIn(
  calendarId: string,
  read: CalendarRead,
  applications: readonly Matched[],
  own: ReadonlySet<string>,
): Omit<KeptInterview, 'foundAt'>[] {
  return read.events.flatMap((event) => {
    const application = interviewFor(event, applications, own);
    if (application === undefined && !saysInterview(event.title)) return [];
    const people = [
      ...new Set(event.people.map(({ email }) => email.toLowerCase().slice(0, 320))),
    ].filter((email) => !own.has(email));
    return [
      {
        uid: event.uid.slice(0, 1000),
        calendarId,
        ...(application === undefined ? {} : { recordId: application.id }),
        title: event.title.slice(0, 1000),
        start: event.start,
        end: event.end,
        place: event.place.slice(0, 2000),
        ...(event.call === undefined ? {} : { call: event.call.slice(0, 2000) }),
        people: people.slice(0, MOST_PEOPLE),
      },
    ];
  });
}
