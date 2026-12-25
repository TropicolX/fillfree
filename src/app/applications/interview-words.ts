import type { Went } from '../../calendars/kept-interviews';
import { WebAddress, type Contact } from '../../tracker/record';
import { asOne, range } from '../../lib/text';
import { writtenIn } from '../../lib/written-in';

/*
 * How an interview's card says it (DESIGN 7, "Interviews"): when, in their own time and format,
 * and how soon; how to get there; and who's in it.
 */

/** "How did it go?": each answer as its pill says it, and as the application's history does. */
export const WENT_WORDS: Record<Went, { pill: string; history: string }> = {
  well: { pill: 'Went well', history: 'went well' },
  unsure: { pill: 'Not sure', history: 'not sure' },
  badly: { pill: 'Went badly', history: 'went badly' },
};

const DAY = 86_400_000;

const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);

/** Whole days from today to its day, by their own days. */
const daysTo = (start: number, now: number) =>
  // Rounded, as a day the clocks change on is an hour short or long.
  Math.round((midnight(start) - midnight(now)) / DAY);

/** How soon it is, by their own days: "Today", "Tomorrow", "In 3 days"; nothing once it's past. */
export function soonWords(start: number, now: number): string | undefined {
  const days = daysTo(start, now);
  if (days < 0) return undefined;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  // Said as one: a line never breaks inside it.
  return `In\u00a0${days}\u00a0days`;
}

/** Whether it's today or tomorrow, the next thing to get ready for. */
export function isNext(start: number, now: number): boolean {
  const days = daysTo(start, now);
  return days === 0 || days === 1;
}

/**
 * Its day and time, in their own format: "Thu 18 Dec, 14:00 to 14:45", with the year where it
 * isn't this one, and the end's day where it ends on another. A day, a time and a range within a
 * day are each said as one, so a line never ends inside them.
 */
export function timeWords(start: number, end: number, now: number, locale = writtenIn()): string {
  const thisYear = new Date(now).getFullYear();
  const day = (at: number) =>
    asOne(
      new Date(at).toLocaleDateString(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        ...(new Date(at).getFullYear() === thisYear ? {} : { year: 'numeric' }),
      }),
    );
  const time = (at: number) =>
    asOne(new Date(at).toLocaleTimeString(locale, { timeStyle: 'short' }));
  const starts = `${day(start)}, ${time(start)}`;
  if (end <= start) return starts;
  return midnight(end) === midnight(start)
    ? `${day(start)}, ${range(time(start), time(end))}`
    : // Across two days the whole is too long to hold on a line: "to" stays with its end.
      `${starts} to\u00a0${day(end)}, ${time(end)}`;
}

/** The most people named; the rest are counted. */
const NAMED = 2;

/**
 * Who's in it besides them: each a contact's name where they have one by that email, else
 * counted ("With Ama Mensah and 2 others", "With 3 people"); nothing where it's only them.
 */
export function withWords(people: readonly string[], contacts: readonly Contact[]): string {
  const names = new Map(
    contacts.flatMap(({ email, name }) =>
      email === undefined ? [] : [[email.toLowerCase(), name]],
    ),
  );
  const named = [...new Set(people.flatMap((email) => names.get(email) ?? []))].slice(0, NAMED);
  const others = people.length - named.length;
  if (named.length === 0) {
    if (others === 0) return '';
    return others === 1 ? 'With 1 person' : `With ${others} people`;
  }
  const said = [...named, ...(others === 0 ? [] : [others === 1 ? '1 other' : `${others} others`])];
  const last = said.pop();
  return `With ${said.length === 0 ? '' : `${said.join(', ')} and `}${last}`;
}

/** Words a title has for being an interview's, which say nothing of which one. */
const ANY_INTERVIEW = new Set([
  'interview',
  'interviews',
  'with',
  'at',
  'for',
  'of',
  'the',
  'a',
  'an',
  'and',
  'your',
]);

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Whether an event's title says something its application's name doesn't: "Phone screen" does,
 * "Deck officer interview, Harbourline" under "Deck Officer · Harbourline" doesn't.
 */
export function titleAdds(
  title: string,
  application: { title: string; company?: string | undefined },
): boolean {
  const said = new Set(wordsOf(`${application.title} ${application.company ?? ''}`));
  return wordsOf(title).some((word) => !said.has(word) && !ANY_INTERVIEW.has(word));
}

/** The address to open where `text` is a web address alone, else nothing. */
export function webAddress(text: string | undefined): string | undefined {
  const trimmed = text?.trim();
  if (trimmed === undefined || trimmed === '') return undefined;
  return WebAddress.safeParse(trimmed).success ? trimmed : undefined;
}

/** Its call's address: the one the calendar keeps apart, else a place that's a web address. */
export const callAddress = ({ call, place }: { call?: string | undefined; place: string }) =>
  webAddress(call) ?? webAddress(place);
