import { describe, expect, it } from 'vitest';
import type { Stage } from '../tracker/record';
import { interviewFor, interviewsIn, names, saysInterview, type Matched } from './found';
import type { CalendarEvent } from './ical';

/* Which application a calendar's event is an interview for, over made-up applications. */

const application = (
  id: string,
  company: string | undefined,
  more: { title?: string; stage?: Stage; emails?: string[]; movedAt?: number } = {},
): Matched => ({
  id,
  title: more.title ?? 'Deck Officer',
  ...(company === undefined ? {} : { company }),
  stage: more.stage ?? 'applied',
  contacts: (more.emails ?? []).map((email, at) => ({
    id: `${id}-${String(at)}`,
    name: `Contact ${String(at)}`,
    email,
  })),
  moves: more.movedAt === undefined ? [] : [{ to: more.stage ?? 'applied', at: more.movedAt }],
  createdAt: 1,
});

const event = (more: Partial<CalendarEvent> = {}): CalendarEvent => ({
  uid: 'event-1@calendar.example',
  title: 'Interview',
  start: Date.UTC(2026, 11, 18, 13),
  end: Date.UTC(2026, 11, 18, 13, 45),
  place: '',
  notes: '',
  people: [],
  ...more,
});

const NOBODY = new Set<string>();

describe('an event naming a company', () => {
  it('names it as whole words, case aside, its legal ending aside', () => {
    expect(names('Interview with harbourline', 'Harbourline Ltd')).toBe(true);
    expect(names('Call: Northwind   Freight', 'Northwind Freight, Inc.')).toBe(true);
    expect(names('Panel, Practice Studio', 'Practice Studio GmbH')).toBe(true);
    expect(names('Onsite at Brightwater Ports', 'Brightwater Ports AS')).toBe(true);
    expect(names('Kofi / Island Lines (Ystad)', 'Island Lines')).toBe(true);
  });

  it('doesn’t find a name inside another word, or one too short to mean anything', () => {
    expect(names('Harbourliner shuttle', 'Harbourline')).toBe(false);
    expect(names('Coffee with Esi', 'Harbourline')).toBe(false);
    expect(names('X marks the spot', 'X')).toBe(false);
    expect(names('Ltd', 'Ltd')).toBe(true);
  });
});

describe('the application an event is an interview for', () => {
  it('is the one one of whose contacts is in it, before one it names', () => {
    const harbourline = application('harbourline', 'Harbourline', {
      emails: ['Ama.Mensah@harbourline.example'],
    });
    const northwind = application('northwind', 'Northwind Freight');

    const found = interviewFor(
      event({
        title: 'Chat with Northwind Freight',
        people: [{ email: 'ama.mensah@harbourline.example' }],
      }),
      [northwind, harbourline],
      NOBODY,
    );
    expect(found?.id).toBe('harbourline');
  });

  it('is the one whose company its title, place or notes name', () => {
    const apps = [application('harbourline', 'Harbourline'), application('island', 'Island Lines')];

    expect(interviewFor(event({ title: 'Harbourline: first call' }), apps, NOBODY)?.id).toBe(
      'harbourline',
    );
    expect(interviewFor(event({ place: 'Island Lines, pier 4' }), apps, NOBODY)?.id).toBe('island');
    expect(
      interviewFor(event({ notes: 'Booked by the Island Lines team.' }), apps, NOBODY)?.id,
    ).toBe('island');
    expect(interviewFor(event({ title: 'Dentist' }), apps, NOBODY)).toBeUndefined();
  });

  it('leaves out applications still saved, and the person’s own address', () => {
    const saved = application('saved', 'Harbourline', { stage: 'saved' });
    const self = application('self', undefined, { emails: ['ines@example.com'] });

    expect(interviewFor(event({ title: 'Harbourline' }), [saved], NOBODY)).toBeUndefined();
    expect(
      interviewFor(
        event({ people: [{ email: 'ines@example.com' }] }),
        [self],
        new Set(['ines@example.com']),
      ),
    ).toBeUndefined();
  });

  it('is the one whose job title it names where two fit, else the one moved last', () => {
    const pilot = application('pilot', 'Harbourline', { title: 'Harbour Pilot', movedAt: 10 });
    const officer = application('officer', 'Harbourline', { title: 'Deck Officer', movedAt: 20 });

    expect(
      interviewFor(
        event({ title: 'Harbourline: Harbour Pilot interview' }),
        [officer, pilot],
        NOBODY,
      )?.id,
    ).toBe('pilot');
    expect(interviewFor(event({ title: 'Harbourline' }), [pilot, officer], NOBODY)?.id).toBe(
      'officer',
    );
  });
});

describe('the interviews kept from a calendar', () => {
  it('keeps each one found with its application, and only what its card shows', () => {
    const harbourline = application('harbourline', 'Harbourline');
    const found = interviewsIn(
      'calendar-1',
      {
        name: 'Ines Marlow',
        busyOnly: false,
        events: [
          event({
            uid: 'one@calendar.example',
            title: 'Harbourline interview',
            place: 'https://meet.example/abc',
            notes: 'Bring your portfolio.',
            call: 'https://meet.example/abc',
            people: [
              { email: 'Ama.Mensah@harbourline.example', name: 'Ama Mensah' },
              { email: 'ama.mensah@harbourline.example' },
              { email: 'ines@example.com' },
            ],
          }),
          event({ uid: 'two@calendar.example', title: 'Dentist' }),
        ],
      },
      [harbourline],
      new Set(['ines@example.com']),
    );

    expect(found).toEqual([
      {
        uid: 'one@calendar.example',
        calendarId: 'calendar-1',
        recordId: 'harbourline',
        title: 'Harbourline interview',
        start: Date.UTC(2026, 11, 18, 13),
        end: Date.UTC(2026, 11, 18, 13, 45),
        place: 'https://meet.example/abc',
        call: 'https://meet.example/abc',
        people: ['ama.mensah@harbourline.example'],
      },
    ]);
  });
});

describe('an event’s title saying it’s an interview', () => {
  it('says it with each of its words, as whole words, case aside', () => {
    for (const title of [
      'Interview',
      'Phone SCREEN with Kojo',
      'Screening call',
      'Onsite: day two',
      'Panel (3 people)',
      'Technical assessment',
    ])
      expect(saysInterview(title), title).toBe(true);
  });

  it('doesn’t say it with one of its words inside another', () => {
    for (const title of ['Interviewer training', 'Screenshots for the deck', 'Solar panels fitted'])
      expect(saysInterview(title), title).toBe(false);
  });
});

describe('an event naming no application', () => {
  it('is kept with none where its title says it’s an interview, not where only its notes do', () => {
    const found = interviewsIn(
      'calendar-1',
      {
        name: 'Ines Marlow',
        busyOnly: false,
        events: [
          event({ uid: 'one@calendar.example', title: 'Phone screen', notes: 'Bring your CV.' }),
          event({
            uid: 'two@calendar.example',
            title: 'Catch-up with Kojo',
            notes: 'Click here to share your screen.',
          }),
        ],
      },
      [application('harbourline', 'Harbourline')],
      NOBODY,
    );

    expect(found).toEqual([
      {
        uid: 'one@calendar.example',
        calendarId: 'calendar-1',
        title: 'Phone screen',
        start: Date.UTC(2026, 11, 18, 13),
        end: Date.UTC(2026, 11, 18, 13, 45),
        place: '',
        people: [],
      },
    ]);
  });
});
