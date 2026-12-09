import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { ABOUT, aboutAsks, aboutDraft, aboutFacts } from './about-you';

/* About you (SPEC 4.14; DESIGN 6): the card's taps, and its draft for a made-up deck officer. */

const job = (id: string, company: string, title: string, more: Record<string, unknown> = {}) => ({
  id,
  company,
  title,
  start: '2019',
  end: '2021',
  ...more,
});

const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  experience: [
    job('j1', 'Gullrock Ferries', 'Deckhand', { start: '2016', end: '2018' }),
    job('j2', 'Harbour Ferries', 'Deck officer', { start: '2021', end: null, current: true }),
  ],
  skills: [
    { id: 's1', name: 'Chart plotter' },
    { id: 's2', name: 'Radar' },
    { id: 's3', name: 'Tide tables' },
    { id: 's4', name: 'Knots' },
  ],
});

const WANTS = 'I’m looking for a bigger crew to learn from';

describe('the about-you card', () => {
  it('asks to pick a few, then their own words', () => {
    const { asks, lineLabel } = aboutAsks(aboutFacts(profile, WANTS));

    expect(asks.map(({ prompt, many }) => [prompt, many])).toEqual([['Pick a few', true]]);
    expect(asks[0]?.choices.map(({ words }) => words)).toEqual([
      'What I do now',
      'What I’m good at',
      'What I want next',
      'Something outside work',
    ]);
    expect(lineLabel).toBe('In your own words (optional)');
  });

  it('offers only taps with something true behind them, and always their own words', () => {
    const { asks } = aboutAsks(aboutFacts(undefined));

    expect(asks[0]?.choices.map(({ words }) => words)).toEqual(['Something outside work']);
  });
});

describe('the about-you draft', () => {
  const facts = aboutFacts(profile, WANTS);

  it('makes a short answer from taps alone, from what the resume says', () => {
    expect(aboutDraft({ about: [ABOUT.now, ABOUT.good] }, '', facts)).toBe(
      'I work at Harbour Ferries as Deck officer. I’m good at Chart plotter, Radar and Tide tables.',
    );
  });

  it('says what they want next in their own words, then their line', () => {
    expect(aboutDraft({ about: [ABOUT.next, ABOUT.outside] }, 'I row on weekends', facts)).toBe(
      `${WANTS}. I row on weekends.`,
    );
    expect(aboutDraft({ about: [ABOUT.next] }, 'on weekends I row', facts)).toBe(
      `${WANTS}. On weekends I row.`,
    );
  });

  it('adds nothing for a tap with nothing true behind it, and writes nothing from nothing', () => {
    const none = aboutFacts(undefined);

    expect(
      aboutDraft({ about: [ABOUT.now, ABOUT.good, ABOUT.next, ABOUT.outside] }, '', none),
    ).toBe('');
    expect(aboutDraft({ about: [] }, '  ', facts)).toBe('');
  });

  it('takes the job they’re in, or else the one they left last', () => {
    expect(facts.now).toEqual({ title: 'Deck officer', company: 'Harbour Ferries', current: true });
    const left = Profile.parse({
      ...profile,
      experience: [
        job('j1', 'Gullrock Ferries', 'Deckhand', { start: '2016', end: '2018' }),
        job('j3', 'Sound Pilots', 'Pilot boat crew', { start: '2018', end: '2020' }),
      ],
    });
    expect(aboutFacts(left).now).toEqual({
      title: 'Pilot boat crew',
      company: 'Sound Pilots',
      current: false,
    });
    // A job they've left is said as one they've left.
    expect(aboutDraft({ about: [ABOUT.now] }, '', aboutFacts(left))).toBe(
      'Most recently, I worked at Sound Pilots as Pilot boat crew.',
    );
  });
});
