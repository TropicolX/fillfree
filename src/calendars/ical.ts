import { instantIn, offsetOf, wallOf, yearlyOf, type Observance, type Zone } from './zones';

/*
 * A calendar's private iCal file read (RFC 5545; DESIGN 7, "Interviews"). Only events that happen
 * once, at a time, are read: an interview is booked once, so an event that repeats, one of a
 * repeating event's days, one all day long and one cancelled are left out, as is anything outside
 * the window asked for.
 */

/** An event of a calendar, as fillfree reads one. */
export interface CalendarEvent {
  /** Its id in its calendar, the same each time it's read. */
  uid: string;
  title: string;
  /** When it starts and ends. */
  start: number;
  end: number;
  /** Where: words, or a web address. */
  place: string;
  notes: string;
  /** Who's in it, the one who invited them among them: each by email, with a name where given. */
  people: { email: string; name?: string }[];
  /** Its call's address, where the calendar keeps one apart from its place (Google Meet's). */
  call?: string;
}

/** What a calendar's file says. */
export interface CalendarRead {
  /** Its own name, where it has one: Google's is the calendar's name, Outlook's "Calendar". */
  name?: string;
  events: CalendarEvent[];
  /** Whether it shares only when they're busy, as Outlook's least detail does: no titles. */
  busyOnly: boolean;
}

interface Property {
  name: string;
  params: ReadonlyMap<string, string>;
  value: string;
}

interface Component {
  name: string;
  properties: Property[];
  children: Component[];
}

/** A file's lines, a folded one joined back to the line it continues (RFC 5545 3.1). */
function linesOf(text: string): string[] {
  const lines: string[] = [];
  for (const line of text.split(/\r\n|\n|\r/u)) {
    const last = lines.length - 1;
    if ((line.startsWith(' ') || line.startsWith('\t')) && last >= 0) {
      lines[last] = `${lines[last] ?? ''}${line.slice(1)}`;
    } else if (line.trim() !== '') lines.push(line);
  }
  return lines;
}

/** Splits at each `mark` outside double quotes, as a parameter's value may hold one. */
function splitOutside(text: string, mark: string): string[] {
  const parts: string[] = [];
  let quoted = false;
  let from = 0;
  for (let at = 0; at < text.length; at += 1) {
    const char = text.charAt(at);
    if (char === '"') quoted = !quoted;
    else if (char === mark && !quoted) {
      parts.push(text.slice(from, at));
      from = at + 1;
    }
  }
  return [...parts, text.slice(from)];
}

/** A line's name, parameters and value: `DTSTART;TZID=Europe/London:20261218T140000`. */
function propertyOf(line: string): Property | undefined {
  const [head = '', ...rest] = splitOutside(line, ':');
  if (rest.length === 0) return undefined;
  const [name = '', ...params] = splitOutside(head, ';');
  return {
    name: name.toUpperCase(),
    params: new Map(
      params.flatMap((param) => {
        const equals = param.indexOf('=');
        if (equals < 1) return [];
        const value = param.slice(equals + 1).replace(/^"(.*)"$/u, '$1');
        return [[param.slice(0, equals).toUpperCase(), value] as const];
      }),
    ),
    value: rest.join(':'),
  };
}

/** The file's components as a tree, under one standing for the file. */
function treeOf(lines: readonly string[]): Component {
  const root: Component = { name: '', properties: [], children: [] };
  const open = [root];
  for (const line of lines) {
    const property = propertyOf(line);
    const inside = open.at(-1) ?? root;
    if (property === undefined) continue;
    if (property.name === 'BEGIN') {
      const child: Component = { name: property.value.toUpperCase(), properties: [], children: [] };
      inside.children.push(child);
      open.push(child);
    } else if (property.name === 'END') {
      if (open.length > 1) open.pop();
    } else inside.properties.push(property);
  }
  return root;
}

const first = (component: Component, name: string) =>
  component.properties.find((property) => property.name === name);

/** A text value with its escapes read: "\n" a new line, "\," a comma. */
const textOf = (value: string) =>
  value.replace(/\\([\\;,nN])/gu, (_, char: string) =>
    char === 'n' || char === 'N' ? '\n' : char,
  );

/** The zones a file defines, by their TZID. */
function zonesOf(calendar: Component): Map<string, Zone> {
  const zones = new Map<string, Zone>();
  for (const zone of calendar.children.filter(({ name }) => name === 'VTIMEZONE')) {
    const id = first(zone, 'TZID')?.value;
    if (id === undefined) continue;
    const observances = zone.children.flatMap((observance): Observance[] => {
      const start = wallOf(first(observance, 'DTSTART')?.value ?? '');
      const from = offsetOf(first(observance, 'TZOFFSETFROM')?.value ?? '');
      const to = offsetOf(first(observance, 'TZOFFSETTO')?.value ?? '');
      if (start === undefined || from === undefined || to === undefined) return [];
      const rule = first(observance, 'RRULE');
      const { year, month, day, hour, minute, second } = start;
      return [
        {
          start: Date.UTC(year, month - 1, day, hour, minute, second),
          from,
          to,
          rule: rule === undefined ? undefined : yearlyOf(rule.value),
        },
      ];
    });
    if (observances.length > 0) zones.set(id, observances);
  }
  return zones;
}

/** When a date-time property stands for; none for a date alone, as an all-day event has. */
function instantOf(
  property: Property | undefined,
  zones: ReadonlyMap<string, Zone>,
): number | undefined {
  if (property === undefined || property.params.get('VALUE') === 'DATE') return undefined;
  const wall = wallOf(property.value);
  if (wall === undefined) return undefined;
  if (property.value.trim().endsWith('Z')) {
    const { year, month, day, hour, minute, second } = wall;
    return Date.UTC(year, month - 1, day, hour, minute, second);
  }
  return instantIn(wall, property.params.get('TZID'), zones);
}

/** A duration ("PT45M", "P1DT2H") in milliseconds. */
function durationOf(value: string): number | undefined {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/u.exec(
    value.trim(),
  );
  if (!match) return undefined;
  // A part the duration doesn't have is unmatched, though the array's type doesn't say so.
  const [weeks, days, hours, minutes, seconds] = match
    .slice(2)
    .map((part: string | undefined) => Number(part ?? 0));
  const total =
    ((((weeks ?? 0) * 7 + (days ?? 0)) * 24 + (hours ?? 0)) * 60 + (minutes ?? 0)) * 60 +
    (seconds ?? 0);
  return (match[1] === '-' ? -1 : 1) * total * 1000;
}

/** An address's email, from "mailto:ama@example.com". */
const emailOf = (value: string) =>
  value
    .trim()
    .replace(/^mailto:/iu, '')
    .toLowerCase();

/** Who's in an event: who invited them and who's invited, each once. */
function peopleOf(event: Component): CalendarEvent['people'] {
  const people = new Map<string, CalendarEvent['people'][number]>();
  for (const property of event.properties) {
    if (property.name !== 'ORGANIZER' && property.name !== 'ATTENDEE') continue;
    const email = emailOf(property.value);
    if (!email.includes('@') || people.has(email)) continue;
    const name = property.params.get('CN')?.trim();
    people.set(email, name === undefined || name === '' ? { email } : { email, name });
  }
  return [...people.values()];
}

/** The titles Outlook gives events where it shares only when they're busy. */
const BUSY = new Set(['busy', 'free', 'tentative', 'away', 'working elsewhere', 'out of office']);

/** An event as fillfree reads it; none for one it leaves out (see the file's head). */
function eventOf(event: Component, zones: ReadonlyMap<string, Zone>): CalendarEvent | undefined {
  const uid = first(event, 'UID')?.value.trim();
  const status = first(event, 'STATUS')?.value.trim().toUpperCase();
  const repeats = ['RRULE', 'RDATE', 'RECURRENCE-ID'].some((name) => first(event, name));
  if (!uid || status === 'CANCELLED' || repeats) return undefined;
  const start = instantOf(first(event, 'DTSTART'), zones);
  if (start === undefined) return undefined;
  const ends = first(event, 'DTEND');
  const lasts = durationOf(first(event, 'DURATION')?.value ?? '');
  const end = ends === undefined ? start + (lasts ?? 0) : instantOf(ends, zones);
  if (end === undefined) return undefined;
  const call = first(event, 'X-GOOGLE-CONFERENCE')?.value.trim();
  return {
    uid,
    title: textOf(first(event, 'SUMMARY')?.value ?? '').trim(),
    start,
    end,
    place: textOf(first(event, 'LOCATION')?.value ?? '').trim(),
    notes: textOf(first(event, 'DESCRIPTION')?.value ?? '').trim(),
    people: peopleOf(event),
    ...(call ? { call } : {}),
  };
}

/**
 * The events a calendar's file holds between `from` and `to` (see the file's head); none where
 * it isn't a calendar, as a sign-in page isn't.
 */
export function readCalendar(text: string, from: number, to: number): CalendarRead | undefined {
  const calendar = treeOf(linesOf(text)).children.find(({ name }) => name === 'VCALENDAR');
  if (calendar === undefined) return undefined;
  const zones = zonesOf(calendar);
  const all = calendar.children.filter(({ name }) => name === 'VEVENT');
  const titles = all.map((event) =>
    textOf(first(event, 'SUMMARY')?.value ?? '')
      .trim()
      .toLowerCase(),
  );
  const events = all
    .map((event) => eventOf(event, zones))
    .filter((event) => event !== undefined)
    .filter(({ start, end }) => end >= from && start <= to);
  const name = textOf(first(calendar, 'X-WR-CALNAME')?.value ?? '').trim();
  return {
    ...(name === '' ? {} : { name }),
    events,
    busyOnly: titles.length > 0 && titles.every((title) => BUSY.has(title)),
  };
}
