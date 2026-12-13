import { describe, expect, it } from 'vitest';
import { readCalendar } from './ical';

/*
 * Calendars made up for these tests, shaped as Google's and Outlook's private files are: Google
 * names its zones as the browser does, Outlook by Windows names it defines in the file.
 */

const crlf = (lines: readonly string[]) => `${lines.join('\r\n')}\r\n`;

const GOOGLE = crlf([
  'BEGIN:VCALENDAR',
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'VERSION:2.0',
  'X-WR-CALNAME:Linnea Haverkamp',
  'X-WR-TIMEZONE:Europe/Stockholm',
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Stockholm',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Europe/Stockholm:20261218T140000',
  'DTEND;TZID=Europe/Stockholm:20261218T144500',
  'UID:harbourline-1@google.com',
  'ORGANIZER;CN=Ama Mensah:mailto:Ama.Mensah@harbourline.example',
  'ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=Linnea Haverkamp;X-NUM-GUE',
  ' STS=0:mailto:linnea@example.com',
  'ATTENDEE;CN="Asante, Kofi":mailto:kofi.asante@harbourline.example',
  'X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij',
  'DESCRIPTION:Harbour Pilot\\, first interview.\\nJoin with Google Meet: https://meet',
  ' .google.com/abc-defg-hij',
  'LOCATION:Harbourline\\, Ystad',
  'STATUS:CONFIRMED',
  'SUMMARY:Interview: Linnea Haverkamp / Harbourline',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'DESCRIPTION:This is an event reminder',
  'TRIGGER:-P0DT0H10M0S',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20261220T090000Z',
  'DURATION:PT30M',
  'UID:brightwater-1@google.com',
  'SUMMARY:Call with Brightwater Ports',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Europe/Stockholm:20261201T091500',
  'DTEND;TZID=Europe/Stockholm:20261201T093000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO',
  'UID:standup@google.com',
  'SUMMARY:Stand-up',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Europe/Stockholm:20261208T091500',
  'DTEND;TZID=Europe/Stockholm:20261208T093000',
  'RECURRENCE-ID;TZID=Europe/Stockholm:20261207T091500',
  'UID:standup@google.com',
  'SUMMARY:Stand-up (moved)',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20261224',
  'DTEND;VALUE=DATE:20261225',
  'UID:holiday@google.com',
  'SUMMARY:Christmas Eve',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20261222T100000Z',
  'DTEND:20261222T110000Z',
  'UID:island-lines@google.com',
  'STATUS:CANCELLED',
  'SUMMARY:Interview with Island Lines',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20250110T100000Z',
  'DTEND:20250110T110000Z',
  'UID:long-ago@google.com',
  'SUMMARY:Interview with Northwind Freight',
  'END:VEVENT',
  'END:VCALENDAR',
]);

const OUTLOOK = crlf([
  'BEGIN:VCALENDAR',
  'METHOD:PUBLISH',
  'PRODID:Microsoft Exchange Server 2010',
  'VERSION:2.0',
  'X-WR-CALNAME:Calendar',
  'BEGIN:VTIMEZONE',
  'TZID:GMT Standard Time',
  'BEGIN:STANDARD',
  'DTSTART:16010101T020000',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0000',
  'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10',
  'END:STANDARD',
  'BEGIN:DAYLIGHT',
  'DTSTART:16010101T010000',
  'TZOFFSETFROM:+0000',
  'TZOFFSETTO:+0100',
  'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3',
  'END:DAYLIGHT',
  'END:VTIMEZONE',
  'BEGIN:VTIMEZONE',
  'TZID:Eastern Standard Time',
  'BEGIN:STANDARD',
  'DTSTART:16010101T020000',
  'TZOFFSETFROM:-0400',
  'TZOFFSETTO:-0500',
  'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=1SU;BYMONTH=11',
  'END:STANDARD',
  'BEGIN:DAYLIGHT',
  'DTSTART:16010101T020000',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0400',
  'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=2SU;BYMONTH=3',
  'END:DAYLIGHT',
  'END:VTIMEZONE',
  'BEGIN:VEVENT',
  'UID:040000008200E00074C5B7101A82E00800000000',
  'SUMMARY:Practice Studio - technical interview',
  'DTSTART;TZID=GMT Standard Time:20260715T140000',
  'DTEND;TZID=GMT Standard Time:20260715T150000',
  'LOCATION:https://teams.microsoft.com/l/meetup-join/19%3ameeting',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:040000008200E00074C5B7101A82E00800000001',
  'SUMMARY:Practice Studio - final round',
  'DTSTART;TZID=GMT Standard Time:20261118T140000',
  'DTEND;TZID=GMT Standard Time:20261118T150000',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:040000008200E00074C5B7101A82E00800000002',
  'SUMMARY:Northwind Freight screen',
  'DTSTART;TZID="Eastern Standard Time":20260310T093000',
  'DTEND;TZID="Eastern Standard Time":20260310T100000',
  'END:VEVENT',
  'END:VCALENDAR',
]);

const BUSY = crlf([
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:1',
  'SUMMARY:Busy',
  'DTSTART:20261218T140000Z',
  'DTEND:20261218T150000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:2',
  'SUMMARY:Tentative',
  'DTSTART:20261219T140000Z',
  'DTEND:20261219T150000Z',
  'END:VEVENT',
  'END:VCALENDAR',
]);

const at = (iso: string) => Date.parse(iso);
const ALL = [at('2026-01-01T00:00:00Z'), at('2027-01-01T00:00:00Z')] as const;

describe('a calendar’s private file, read (SPEC 4.12)', () => {
  it('reads an event once, at its time, with who’s in it, its call and its words', () => {
    const read = readCalendar(GOOGLE, ...ALL);

    expect(read?.busyOnly).toBe(false);
    expect(read?.events[0]).toEqual({
      uid: 'harbourline-1@google.com',
      title: 'Interview: Linnea Haverkamp / Harbourline',
      // Stockholm is an hour ahead of UTC in December.
      start: at('2026-12-18T13:00:00Z'),
      end: at('2026-12-18T13:45:00Z'),
      place: 'Harbourline, Ystad',
      // The event's own description, its folded line joined, not its reminder's.
      notes:
        'Harbour Pilot, first interview.\nJoin with Google Meet: https://meet.google.com/abc-defg-hij',
      people: [
        { email: 'ama.mensah@harbourline.example', name: 'Ama Mensah' },
        { email: 'linnea@example.com', name: 'Linnea Haverkamp' },
        { email: 'kofi.asante@harbourline.example', name: 'Asante, Kofi' },
      ],
      call: 'https://meet.google.com/abc-defg-hij',
    });
  });

  it('ends an event its duration after it starts, and keeps none that repeat, last all day or were cancelled', () => {
    const read = readCalendar(GOOGLE, ...ALL);

    expect(read?.events.map(({ uid }) => uid)).toEqual([
      'harbourline-1@google.com',
      'brightwater-1@google.com',
    ]);
    expect(read?.events[1]).toMatchObject({
      start: at('2026-12-20T09:00:00Z'),
      end: at('2026-12-20T09:30:00Z'),
      place: '',
      people: [],
    });
    expect(read?.events[1]).not.toHaveProperty('call');
  });

  it('keeps only what falls in the window asked for', () => {
    const read = readCalendar(GOOGLE, at('2026-12-19T00:00:00Z'), at('2026-12-31T00:00:00Z'));

    expect(read?.events.map(({ uid }) => uid)).toEqual(['brightwater-1@google.com']);
  });

  it('reads a time in a zone the file defines, in summer and in winter', () => {
    const read = readCalendar(OUTLOOK, ...ALL);

    expect(
      read?.events.map(({ title, start, end, place }) => ({ title, start, end, place })),
    ).toEqual([
      {
        title: 'Practice Studio - technical interview',
        // British Summer Time, an hour ahead of UTC.
        start: at('2026-07-15T13:00:00Z'),
        end: at('2026-07-15T14:00:00Z'),
        place: 'https://teams.microsoft.com/l/meetup-join/19%3ameeting',
      },
      {
        title: 'Practice Studio - final round',
        start: at('2026-11-18T14:00:00Z'),
        end: at('2026-11-18T15:00:00Z'),
        place: '',
      },
      {
        // New York's summer time starts on the second Sunday of March: the 8th in 2026.
        title: 'Northwind Freight screen',
        start: at('2026-03-10T13:30:00Z'),
        end: at('2026-03-10T14:00:00Z'),
        place: '',
      },
    ]);
  });

  it('reads a calendar’s own name, where it has one', () => {
    expect(readCalendar(GOOGLE, ...ALL)?.name).toBe('Linnea Haverkamp');
    expect(readCalendar(OUTLOOK, ...ALL)?.name).toBe('Calendar');
    expect(readCalendar(BUSY, ...ALL)).not.toHaveProperty('name');
  });

  it('says a calendar shares only when they’re busy', () => {
    expect(readCalendar(BUSY, ...ALL)?.busyOnly).toBe(true);
    expect(readCalendar(OUTLOOK, ...ALL)?.busyOnly).toBe(false);
    // One busy block among titled events is someone's own.
    const mixed = BUSY.replace('SUMMARY:Tentative', 'SUMMARY:Harbourline interview');
    expect(readCalendar(mixed, ...ALL)?.busyOnly).toBe(false);
  });

  it('reads nothing from what isn’t a calendar, as a sign-in page isn’t', () => {
    expect(readCalendar('<!doctype html><title>Sign in</title>', ...ALL)).toBeUndefined();
    expect(readCalendar('', ...ALL)).toBeUndefined();
    expect(readCalendar(crlf(['BEGIN:VCALENDAR', 'END:VCALENDAR']), ...ALL)).toEqual({
      events: [],
      busyOnly: false,
    });
  });
});
