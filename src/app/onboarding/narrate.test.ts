import { describe, expect, it } from 'vitest';
import type { Topic } from '../../engine/classify';
import { narrate, type Filled } from './narrate';

const at = (minute: number) => new Date(2026, 10, 29, 14, minute);
const time = (when: Date) => `14:${String(when.getMinutes()).padStart(2, '0')}`;
const fromProfile = (topic: Topic, minute = 2): Filled => ({
  topic,
  from: 'profile',
  at: at(minute),
});
const fromSaved = (topic: Topic, minute = 2): Filled => ({ topic, from: 'saved', at: at(minute) });

const lines = (filled: Filled[]) => narrate(filled, time).map(({ text }) => text);

describe('the side panel’s log of a run', () => {
  it('says what’s read from the resume’s jobs by what it says, never as “your details”', () => {
    expect(
      lines([
        fromProfile('worked-here'),
        fromProfile('first-name'),
        fromProfile('years'),
        fromProfile('years'),
        fromProfile('current-title'),
      ]),
    ).toEqual([
      'Said if you’ve worked there before',
      'Filled your name',
      'Filled your years of experience',
      'Filled your job title',
    ]);
  });

  it('tells the fields a group at a time, a name’s parts as one name', () => {
    expect(
      lines([
        fromProfile('first-name'),
        fromProfile('last-name'),
        fromProfile('email'),
        fromProfile('phone'),
        fromProfile('city'),
        fromProfile('linkedin'),
        fromProfile('current-company'),
        fromProfile('current-title'),
      ]),
    ).toEqual([
      'Filled your name',
      'Filled your email and phone',
      'Filled your city',
      'Filled your LinkedIn',
      'Filled your company and job title',
    ]);
  });

  it('lists three or more of a group with commas', () => {
    expect(lines([fromProfile('city'), fromProfile('region'), fromProfile('country')])).toEqual([
      'Filled your city, region and country',
    ]);
  });

  it('tells of a place asked in one line with the rest of where they live', () => {
    expect(lines([fromProfile('location')])).toEqual(['Filled your location']);
    expect(lines([fromProfile('location'), fromProfile('postal-code')])).toEqual([
      'Filled your location and postcode',
    ]);
  });

  it('says where they found the job on a line of its own, where fillfree answered that', () => {
    expect(
      lines([
        fromProfile('email'),
        { topic: 'how-heard', from: 'job', at: at(2) },
        fromProfile('phone'),
      ]),
    ).toEqual(['Filled your email', 'Said where you found the job', 'Filled your phone']);
  });

  it('tells a job put in whole on a line of its own, and under it what to look at', () => {
    const added = (words: string, ...check: string[]): Filled => ({
      topic: 'work-history',
      from: 'added',
      words,
      check,
      at: at(2),
    });
    const told = narrate(
      [
        fromProfile('email'),
        added('Deckhand, Ystad Ferries', 'Start date', 'Company', 'Title'),
        added('Harbour Pilot, Practice Studio'),
        fromProfile('phone'),
      ],
      time,
    );

    expect(told.map(({ text, detail }) => [text, detail])).toEqual([
      ['Filled your email', undefined],
      ['Added Deckhand, Ystad Ferries', 'Check “Start date”, “Company” and “Title”.'],
      ['Added Harbour Pilot, Practice Studio', undefined],
      ['Filled your phone', undefined],
    ]);
  });

  it('says on a line of its own that a list didn’t have their school, and what it chose', () => {
    expect(
      lines([
        fromProfile('email'),
        { topic: 'school', from: 'profile', at: at(2), other: 'Other' },
        fromProfile('degree'),
      ]),
    ).toEqual([
      'Filled your email',
      'Chose “Other”, as your school isn’t in the list',
      'Filled your degree',
    ]);
  });

  it('gives each saved answer its own line, between the fields around it', () => {
    expect(
      lines([fromProfile('email'), fromSaved('visa-sponsorship'), fromProfile('phone')]),
    ).toEqual(['Filled your email', 'Used your saved sponsorship answer', 'Filled your phone']);
  });

  it('names what each saved answer was about, and says only that it was saved when it can’t', () => {
    expect(
      lines([
        fromSaved('work-authorization'),
        fromSaved('start-date'),
        fromSaved('sexual-orientation'),
        fromSaved('veteran-status'),
        fromSaved('cover-letter'),
      ]),
    ).toEqual([
      'Used your saved right-to-work answer',
      'Used your saved start date answer',
      'Used your saved sexual orientation answer',
      'Used your saved veteran status answer',
      'Used a saved answer',
    ]);
  });

  it('grows its newest line as the next field of the group fills, at that field’s time', () => {
    const before = narrate([fromProfile('email', 2)], time);
    const after = narrate([fromProfile('email', 2), fromProfile('phone', 3)], time);
    expect(before).toEqual([{ id: '0', icon: 'done', text: 'Filled your email', time: '14:02' }]);
    expect(after).toEqual([
      { id: '0', icon: 'done', text: 'Filled your email and phone', time: '14:03' },
    ]);
  });

  it('tells of the resume’s file on a line of its own, with the paperclip, and the fields after it apart', () => {
    const told = narrate(
      [
        { topic: 'resume', from: 'file', at: at(1) },
        fromProfile('first-name'),
        fromProfile('last-name'),
      ],
      time,
    );

    expect(told.map(({ icon, text, time: when }) => [icon, text, when])).toEqual([
      ['attached', 'Attached your resume', '14:01'],
      ['done', 'Filled your name', '14:02'],
    ]);
    // A cover letter chosen on its card is told of by what it is.
    expect(lines([{ topic: 'cover-letter', from: 'file', at: at(3) }])).toEqual([
      'Attached your cover letter',
    ]);
  });

  it('tells of the person’s own answer by its question, on a line of its own', () => {
    const told = lines([
      fromProfile('email'),
      { topic: 'visa-sponsorship', from: 'person', asked: 'Will you need sponsorship?', at: at(3) },
      { topic: 'question', from: 'person', asked: 'Pronouns', at: at(3) },
      // A box they ticked on its card, said in that word.
      {
        topic: 'unknown',
        from: 'person',
        asked: 'I agree to the privacy notice',
        ticked: true,
        at: at(3),
      },
      fromProfile('phone', 4),
    ]);

    expect(told).toEqual([
      'Filled your email',
      'Filled in “Will you need sponsorship?”',
      'Filled in “Pronouns”',
      'Ticked “I agree to the privacy notice”',
      'Filled your phone',
    ]);
  });

  it('quotes a long question up to a word’s end, with its spaces made single', () => {
    const asked =
      'We work from the harbour office three days a week.\n   Are you able to join us there on Mondays, Tuesdays and Thursdays?';
    const unbroken = `https://example.com/${'a'.repeat(80)}`;

    expect(
      lines([
        { topic: 'question', from: 'person', asked, at: at(2) },
        { topic: 'question', from: 'person', asked: unbroken, at: at(2) },
      ]),
    ).toEqual([
      'Filled in “We work from the harbour office three days a week. Are you…”',
      `Filled in “${unbroken.slice(0, 60)}…”`,
    ]);
  });
});
