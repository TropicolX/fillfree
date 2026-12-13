/*
 * The instant a calendar's wall time stands for (DESIGN 7, "Interviews"). A time zone is named by
 * its TZID: an IANA name the browser knows (Google's, "Europe/London") is read with the browser's
 * own rules; any other is read from the zone the file itself defines (VTIMEZONE, as Outlook's
 * "GMT Standard Time" is), its yearly changes worked out; a time with no zone is the device's own.
 */

/** A time as a clock on the wall shows it, its month from 1. */
export interface Wall {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** A yearly change of a zone's offset: "the last Sunday of March", as `BYDAY=-1SU;BYMONTH=3`. */
interface Yearly {
  month: number;
  /** Which of the month's `weekday`s: 1 the first, -1 the last. */
  week: number;
  /** 0 for Sunday. */
  weekday: number;
  /** The last change it makes, as a wall time read as UTC, where it ends. */
  until?: number | undefined;
}

/** One of a zone's offsets (STANDARD or DAYLIGHT), from when it first applies. */
export interface Observance {
  /** Its first change, on the wall in the offset before it, read as UTC. */
  start: number;
  /** The offsets before and after its changes, in minutes east of UTC. */
  from: number;
  to: number;
  rule?: Yearly | undefined;
}

/** A zone as a calendar file defines it: its observances. */
export type Zone = readonly Observance[];

const MINUTE = 60_000;

/** A wall time's fields read as if they were UTC: for comparing wall times with each other. */
const asUtc = ({ year, month, day, hour, minute, second }: Wall): number =>
  Date.UTC(year, month - 1, day, hour, minute, second);

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** An offset as a file writes it, "+0100" or "-0530", in minutes east of UTC. */
export function offsetOf(value: string): number | undefined {
  const match = /^([+-])(\d{2})(\d{2})(?:\d{2})?$/u.exec(value.trim());
  if (!match) return undefined;
  const [, sign = '+', hours = '0', minutes = '0'] = match;
  return (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
}

/** A wall time as a file writes it, "20261218T140000" (a trailing "Z" left to the caller). */
export function wallOf(value: string): Wall | undefined {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/u.exec(value.trim());
  if (!match) return undefined;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  if (year === undefined || month === undefined || day === undefined) return undefined;
  return { year, month, day, hour: hour ?? 0, minute: minute ?? 0, second: second ?? 0 };
}

/** A yearly rule the way zones write theirs; one written any other way isn't read. */
export function yearlyOf(rule: string): Yearly | undefined {
  const parts = new Map(
    rule.split(';').map((part) => {
      const [key = '', value = ''] = part.split('=');
      return [key.toUpperCase(), value.toUpperCase()] as const;
    }),
  );
  if (parts.get('FREQ') !== 'YEARLY') return undefined;
  const month = Number(parts.get('BYMONTH'));
  const day = /^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/u.exec(parts.get('BYDAY') ?? '');
  if (!Number.isInteger(month) || month < 1 || month > 12 || !day) return undefined;
  const until = wallOf(parts.get('UNTIL') ?? '');
  return {
    month,
    week: Number(day[1] ?? '1'),
    weekday: WEEKDAYS.indexOf(day[2] ?? ''),
    until: until === undefined ? undefined : asUtc(until),
  };
}

/** The day of a month a yearly rule names in a year: the last Sunday of March 2026 is the 29th. */
function dayIn(year: number, { month, week, weekday }: Yearly): number {
  if (week > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return 1 + ((weekday - first + 7) % 7) + (week - 1) * 7;
  }
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = new Date(Date.UTC(year, month - 1, days)).getUTCDay();
  return days - ((last - weekday + 7) % 7) + (week + 1) * 7;
}

/** When an observance last changed the offset at or before a wall time, read as UTC. */
function lastChange(observance: Observance, wall: number): number | undefined {
  const { start, rule } = observance;
  if (start > wall) return undefined;
  if (rule === undefined) return start;
  const year = new Date(wall).getUTCFullYear();
  const at = new Date(start);
  const changes = [year, year - 1]
    .map((one) =>
      Date.UTC(
        one,
        rule.month - 1,
        dayIn(one, rule),
        at.getUTCHours(),
        at.getUTCMinutes(),
        at.getUTCSeconds(),
      ),
    )
    .filter((change) => change >= start && change <= wall)
    .filter((change) => rule.until === undefined || change <= rule.until);
  return changes[0] ?? (rule.until !== undefined && rule.until <= wall ? rule.until : undefined);
}

/** The offset a file's zone has at a wall time: that of the observance that changed it last. */
export function offsetIn(zone: Zone, wall: Wall): number | undefined {
  const at = asUtc(wall);
  let latest: { change: number; to: number } | undefined;
  for (const observance of zone) {
    const change = lastChange(observance, at);
    if (change !== undefined && (latest === undefined || change > latest.change)) {
      latest = { change, to: observance.to };
    }
  }
  // Before the zone's first change, its first offset.
  return latest?.to ?? zone[0]?.from;
}

/** The browser's rules for an IANA zone, made once each; none where it doesn't know the name. */
const formats = new Map<string, Intl.DateTimeFormat | null>();

function formatFor(zone: string): Intl.DateTimeFormat | undefined {
  if (!formats.has(zone)) {
    try {
      formats.set(
        zone,
        new Intl.DateTimeFormat('en-US', {
          timeZone: zone,
          hourCycle: 'h23',
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
          hour: 'numeric',
          minute: 'numeric',
          second: 'numeric',
        }),
      );
    } catch {
      formats.set(zone, null);
    }
  }
  return formats.get(zone) ?? undefined;
}

/** An IANA zone's offset at an instant, in minutes east of UTC. */
function ianaOffset(format: Intl.DateTimeFormat, instant: number): number {
  const parts = new Map(format.formatToParts(instant).map(({ type, value }) => [type, value]));
  const field = (type: Intl.DateTimeFormatPartTypes) => Number(parts.get(type));
  const wall = Date.UTC(
    field('year'),
    field('month') - 1,
    field('day'),
    field('hour'),
    field('minute'),
    field('second'),
  );
  return Math.round((wall - Math.floor(instant / 1000) * 1000) / MINUTE);
}

/**
 * The instant a wall time stands for in a zone: by the browser's rules where `tzid` is a zone it
 * knows, else by the file's own (`zones`), else the device's own time.
 */
export function instantIn(
  wall: Wall,
  tzid: string | undefined,
  zones: ReadonlyMap<string, Zone>,
): number {
  const at = asUtc(wall);
  const format = tzid === undefined ? undefined : formatFor(tzid);
  if (format !== undefined) {
    // The offset at the wall time read as UTC is a guess; once more from where it lands settles
    // it, unless the wall time is in the hour a change skips.
    const first = ianaOffset(format, at);
    const second = ianaOffset(format, at - first * MINUTE);
    return at - second * MINUTE;
  }
  const zone = tzid === undefined ? undefined : zones.get(tzid);
  const offset = zone === undefined ? undefined : offsetIn(zone, wall);
  if (offset !== undefined) return at - offset * MINUTE;
  const { year, month, day, hour, minute, second } = wall;
  return new Date(year, month - 1, day, hour, minute, second).getTime();
}
