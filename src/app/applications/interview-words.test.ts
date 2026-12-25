import { afterEach, describe, expect, it } from 'vitest';
import type { Contact } from '../../tracker/record';
import { isNext, soonWords, timeWords, titleAdds, webAddress, withWords } from './interview-words';

/* How an interview's card says when it is, how to get there and who's in it. */

// In their own time zone, whatever it is.
const at = (day: number, hour: number, minute = 0, month = 11, year = 2026) =>
  new Date(year, month, day, hour, minute).getTime();
const NOW = at(15, 9);

const zone = process.env['TZ'];

afterEach(() => {
  if (zone === undefined) delete process.env['TZ'];
  else process.env['TZ'] = zone;
});

describe('how soon an interview is', () => {
  it('says today, tomorrow or in how many days by their own days, and nothing once it’s past', () => {
    expect(soonWords(at(15, 8), NOW)).toBe('Today');
    expect(soonWords(at(15, 23, 30), NOW)).toBe('Today');
    expect(soonWords(at(16, 0, 15), NOW)).toBe('Tomorrow');
    expect(soonWords(at(18, 14), NOW)).toBe('In\u00a03\u00a0days');
    expect(soonWords(at(14, 23, 59), NOW)).toBeUndefined();
    // A day late at night is still that day's, and the next morning tomorrow.
    expect(soonWords(at(16, 0, 15), at(15, 23, 50))).toBe('Tomorrow');
  });

  it('counts whole days across a change of the clocks', () => {
    // Clocks go forward in London early on Sunday 29 March 2026, and back on 25 October.
    process.env['TZ'] = 'Europe/London';
    expect(soonWords(at(30, 10, 0, 2), at(28, 23, 30, 2))).toBe('In\u00a02\u00a0days');
    expect(soonWords(at(26, 0, 30, 9), at(24, 23, 30, 9))).toBe('In\u00a02\u00a0days');
  });
});

describe('whether an interview is next', () => {
  it('is today and tomorrow, by their own days', () => {
    expect(isNext(at(15, 8), NOW)).toBe(true);
    expect(isNext(at(16, 23, 30), NOW)).toBe(true);
    expect(isNext(at(17, 0, 15), NOW)).toBe(false);
    expect(isNext(at(16, 0, 15), at(15, 23, 50))).toBe(true);
    expect(isNext(at(14, 10), NOW)).toBe(false);
  });
});

describe('when an interview is', () => {
  it('says its day and its start and end times', () => {
    expect(timeWords(at(18, 14), at(18, 14, 45), NOW, 'en-GB')).toBe(
      'Fri\u00a018\u00a0Dec, 14:00\u00a0to\u00a014:45',
    );
  });

  it('says the year where it isn’t this one, and the end’s day where it ends on another', () => {
    expect(timeWords(at(1, 9, 0, 0, 2027), at(1, 10, 0, 0, 2027), NOW, 'en-GB')).toBe(
      'Fri,\u00a01\u00a0Jan\u00a02027, 09:00\u00a0to\u00a010:00',
    );
    expect(timeWords(at(18, 23, 30), at(19, 0, 30), NOW, 'en-GB')).toBe(
      'Fri\u00a018\u00a0Dec, 23:30 to\u00a0Sat\u00a019\u00a0Dec, 00:30',
    );
  });

  it('says only when it starts where it has no length', () => {
    expect(timeWords(at(18, 14), at(18, 14), NOW, 'en-GB')).toBe('Fri\u00a018\u00a0Dec, 14:00');
  });

  it('says it as their own language does', () => {
    expect(timeWords(at(18, 14), at(18, 14, 45), NOW, 'en-US')).toMatch(
      /^Fri,\u00a0Dec\u00a018, 2:00\sPM\u00a0to\u00a02:45\sPM$/u,
    );
  });
});

describe('who’s in an interview', () => {
  const contact = (name: string, email?: string): Contact => ({
    id: name,
    name,
    ...(email === undefined ? {} : { email }),
  });
  const contacts = [
    contact('Ama Mensah', 'Ama.Mensah@Harbourline.example'),
    contact('Kofi Asante', 'kofi.asante@harbourline.example'),
    contact('Esi Owusu', 'esi.owusu@harbourline.example'),
    contact('Ato Kwarteng'),
  ];

  it('names their contacts by email, two at most, and counts the rest', () => {
    expect(withWords(['ama.mensah@harbourline.example'], contacts)).toBe('With Ama Mensah');
    expect(
      withWords(['kofi.asante@harbourline.example', 'ama.mensah@harbourline.example'], contacts),
    ).toBe('With Kofi Asante and Ama Mensah');
    expect(withWords(['ama.mensah@harbourline.example', 'talent@ats.example'], contacts)).toBe(
      'With Ama Mensah and 1 other',
    );
    expect(
      withWords(
        [
          'ama.mensah@harbourline.example',
          'kofi.asante@harbourline.example',
          'esi.owusu@harbourline.example',
          'talent@ats.example',
        ],
        contacts,
      ),
    ).toBe('With Ama Mensah, Kofi Asante and 2 others');
  });

  it('counts people none of their contacts are, and says nothing where it’s only them', () => {
    expect(withWords(['talent@ats.example'], contacts)).toBe('With 1 person');
    expect(withWords(['talent@ats.example', 'panel@ats.example'], contacts)).toBe('With 2 people');
    expect(withWords([], contacts)).toBe('');
  });
});

describe('an event’s title under its application’s name', () => {
  const OFFICER = { title: 'Deck Officer', company: 'Harbourline' };

  it('says nothing more where its words are the job’s, the company’s or any interview’s', () => {
    for (const title of [
      'Deck officer interview, Harbourline',
      'Interview with Harbourline',
      'HARBOURLINE: Deck Officer',
      'Interview for the Deck Officer at Harbourline',
      '',
      ' - ',
    ])
      expect(titleAdds(title, OFFICER), title).toBe(false);
  });

  it('says more where any word isn’t theirs, in whatever script', () => {
    for (const title of [
      'Phone screen',
      'Harbourline: second interview',
      'Interview with Ama Mensah, Harbourline',
      'Entretien, Harbourline',
      '面接 Harbourline',
    ])
      expect(titleAdds(title, OFFICER), title).toBe(true);
    // With no company known, its name is news.
    expect(titleAdds('Interview with Harbourline', { title: 'Deck Officer' })).toBe(true);
  });
});

describe('a place to open', () => {
  it('is a web address alone, never a script or words around an address', () => {
    expect(webAddress(' https://meet.example/abc-defg ')).toBe('https://meet.example/abc-defg');
    expect(webAddress('http://meet.example/abc')).toBe('http://meet.example/abc');
    expect(webAddress('javascript:alert(1)')).toBeUndefined();
    expect(webAddress('Harbour House, 2 Quay Street')).toBeUndefined();
    expect(webAddress('Room 4 or https://meet.example/abc')).toBeUndefined();
    expect(webAddress('')).toBeUndefined();
    expect(webAddress(undefined)).toBeUndefined();
  });
});
