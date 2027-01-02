import { describe, expect, it } from 'vitest';
import { invariant } from '../lib/invariant';
import { Profile } from '../profiles/profile';
import { FIRST_QUESTION, firstLine } from './first-line';

const ADA = {
  id: 'ada',
  name: 'Ada’s resume',
  createdAt: 1,
  updatedAt: 1,
  contact: { firstName: 'Ada', lastName: 'Pike', email: 'ada@example.com' },
  headline: 'Deck officer',
  experience: [
    {
      id: 'first',
      title: 'Deckhand',
      company: 'Kelpline',
      start: '2016',
      end: '2018',
      highlights: ['Kept the deck log.'],
    },
    {
      id: 'now',
      title: 'Deck officer',
      company: 'Harbour Ferries',
      start: '2018',
      current: true,
      highlights: [
        'Helped my manager, Bo Lind, rewrite the crew rota.',
        'Cut the fuel bill by £240,000 a year.',
        'Planned the winter timetable for 14 crossings a day.',
        'Ran the lifeboat drills.',
      ],
    },
  ],
  skills: [{ id: 's', name: 'Seamark' }],
};

const person = (change: object = {}) => Profile.parse({ ...ADA, ...change });

const trialFor = (profile: Profile) => {
  const trial = firstLine(profile);
  invariant(trial !== undefined, 'This profile has something to say.');
  return trial;
};

describe('what an AI is asked first', () => {
  it('asks an employer’s question, with the newest of the resume beside it as page text', () => {
    const { messages } = trialFor(person());
    const sent = messages.map(({ content }) => content).join('\n');
    expect(messages.at(-1)?.content.endsWith(FIRST_QUESTION)).toBe(true);
    expect(sent).toContain('<page_content source="their resume">');
    // The job they’re in leads, though the resume lists it last.
    expect(sent.indexOf('Harbour Ferries')).toBeLessThan(sent.indexOf('Kelpline'));
    expect(sent).toContain('Skills: Seamark');
    // A few lines of each job, not all of them, and of the newest two alone.
    expect(sent).not.toContain('lifeboat');
    const older = { id: 'older', title: 'Night Cook', company: 'Kelp Kitchen', end: '2015' };
    const long = trialFor(person({ experience: [older, ...ADA.experience] }));
    const all = long.messages.map(({ content }) => content).join('\n');
    expect(all).toContain('Kelpline');
    expect(all).not.toContain('Kelp Kitchen');
  });

  it('sends nobody’s name, no way to reach them, and a sum only by its size', () => {
    const sent = trialFor(person())
      .messages.map(({ content }) => content)
      .join('\n');
    for (const held of ['Bo Lind', 'Pike', 'ada@example.com', '240,000']) {
      expect(sent).not.toContain(held);
    }
    expect(sent).toContain('Helped my manager rewrite the crew rota.');
  });

  it('asks nothing where the resume says nothing of what they do', () => {
    expect(firstLine(undefined)).toBeUndefined();
    expect(firstLine(person({ experience: [], skills: [] }))).toBeUndefined();
    // Someone who’s studying has something to say.
    const school = { id: 'e', institution: 'Saltmarsh University', degree: 'BA', field: 'History' };
    expect(firstLine(person({ experience: [], education: [school] }))).toBeDefined();
  });
});

describe('the answer, as it’s shown', () => {
  const { keep } = trialFor(person());

  it('is shown where the resume bears it out, as plain text on one line', () => {
    expect(
      keep('"I\'m a **deck officer** at Harbour Ferries.\n\nI helped rewrite the crew rota."'),
    ).toBe('I’m a deck officer at Harbour Ferries. I helped rewrite the crew rota.');
    expect(keep('I’m a deck officer at Harbour Ferries — I plan the winter timetable.')).toBe(
      'I’m a deck officer at Harbour Ferries, I plan the winter timetable.',
    );
  });

  it.each([
    ['an employer it doesn’t name', 'I’m a deck officer at Inkwell Maps, and I plan timetables.'],
    ['a figure it doesn’t give', 'I’m a deck officer at Harbour Ferries with 30 crossings a day.'],
    ['a bigger part than theirs', 'I’m a deck officer at Harbour Ferries. I led the crew rota.'],
    ['a sum by its size in brackets', 'At Harbour Ferries I cut [a sum in the hundreds] of fuel.'],
    ['an answer cut short', 'I’m a deck officer at Harbour Ferries, where I plan the'],
    ['a word or two', 'Deck officer.'],
    [
      'a list, though every line of it is true',
      'I’m a deck officer at Harbour Ferries:\n- I planned the winter timetable.\n- I helped rewrite the crew rota.',
    ],
    ['an AI speaking for itself', 'As an AI, I can’t tell you about myself beyond the crew rota.'],
    ['more than the sheet holds', `I’m a deck officer${' at Harbour Ferries'.repeat(20)}.`],
  ])('isn’t shown with %s', (_, answer) => {
    expect(keep(answer)).toBeUndefined();
  });

  it('is held to its names and figures alone where the resume is in another language', () => {
    const german = trialFor(
      person({
        headline: 'Disponent',
        experience: [
          {
            id: 'now',
            title: 'Disponent',
            company: 'Nordhamn',
            start: '2019',
            current: true,
            highlights: [
              'Plane täglich rund 30 Touren für die Fahrer und schreibe den Dienstplan.',
            ],
          },
        ],
      }),
    );
    expect(german.keep('I’m a dispatcher at Nordhamn, and I designed the rota for 30 tours.')).toBe(
      'I’m a dispatcher at Nordhamn, and I designed the rota for 30 tours.',
    );
    expect(german.keep('I’m a dispatcher at Kelpline, where I plan the tours.')).toBeUndefined();
  });
});
