import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import { Profile } from '../../profiles/profile';
import { NO_STORY, skillAsks, skillDraft, skillFacts, storiesShowing } from './skill-check';

/* The skill check (SPEC 4.14; DESIGN 6): its taps for a made-up deck officer, and its draft. */

const NOW = new Date(Date.UTC(2026, 11, 3));
const QUESTION = 'What is your level of experience with radar?';

// Two whole years with radar by December 2026: since December 2024, in the job they're in.
const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  experience: [
    {
      id: 'j1',
      company: 'Harbour Ferries',
      title: 'Deck officer',
      start: '2024-12',
      end: null,
      current: true,
      highlights: ['Plotted every crossing on the radar'],
    },
  ],
});

const story = (id: string, more: Record<string, unknown>) =>
  BankEntry.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    ...more,
  });

const stories = [
  story('b1', { label: 'Crossed in fog on radar alone', updatedAt: 5 }),
  // Named in a fact they confirmed, and newer.
  story('b2', {
    label: 'Brought the night ferry in',
    updatedAt: 9,
    facts: [{ id: 'f1', text: 'read the radar for the skipper', confirmed: true }],
  }),
  // Named only in a fact they didn't confirm, kept private, under another profile, or not at all.
  story('b3', {
    label: 'Took over the watch',
    facts: [{ id: 'f2', text: 'radar', confirmed: false }],
  }),
  story('b4', { label: 'Radar drill', private: true }),
  story('b5', { label: 'Radar on the cargo run', profileId: 'p2' }),
  story('b6', { label: 'Tied a bowline in the dark' }),
];

describe('what the skill check knows and asks', () => {
  it('reads the skill, the months the resume gives it and the stories that show it', () => {
    expect(skillFacts(QUESTION, profile, stories, NOW)).toEqual({
      skill: 'radar',
      months: 24,
      stories: ['Brought the night ferry in', 'Crossed in fog on radar alone'],
    });
    expect(skillFacts('How would you design a rate limiter?', profile, stories, NOW)).toBe(
      undefined,
    );
  });

  it('counts the months from the jobs on all their profiles, and says where others add to them', () => {
    // A resume that leaves radar out, and another with three years of it, from 2018 to 2021.
    const ashore = Profile.parse({ ...profile, experience: [] });
    const crossings = Profile.parse({
      ...profile,
      id: 'p2',
      name: 'Crossings',
      experience: [
        {
          id: 'j2',
          company: 'Coastal Crossings',
          title: 'Mate',
          start: '2018-01',
          end: '2021-01',
          highlights: ['Kept the radar watch'],
        },
      ],
    });

    expect(skillFacts(QUESTION, ashore, [], NOW, [ashore, crossings])).toEqual({
      skill: 'radar',
      months: 36,
      fromOthers: true,
      stories: [],
    });
    // Its own two years and the other's three, apart; where the profile in use gives them all,
    // there's no other to name.
    expect(skillFacts(QUESTION, profile, [], NOW, [profile, crossings])).toMatchObject({
      months: 60,
      fromOthers: true,
    });
    expect(skillFacts(QUESTION, crossings, [], NOW, [crossings])).not.toHaveProperty('fromOthers');
    const how = skillAsks({ skill: 'radar', months: 36, fromOthers: true, stories: [] });
    expect(how.asks[1]).toMatchObject({
      picked: ['3 to 5 years'],
      note: '3 years on your resumes',
    });
  });

  it('offers a story named by a fact as the Stories page shows it, with a capital', () => {
    const named = story('b7', { label: 'steered by radar through the fog', updatedAt: 12 });
    expect(skillFacts(QUESTION, profile, [named, ...stories], NOW)?.stories).toEqual([
      'Steered by radar through the fog',
      'Brought the night ferry in',
      'Crossed in fog on radar alone',
    ]);
  });

  it('asks the level, how long with the resume’s span picked already, and a story or none', () => {
    const { asks, lineLabel } = skillAsks({
      skill: 'radar',
      months: 24,
      stories: ['Crossed in fog on radar alone'],
    });

    expect(asks.map(({ prompt, choices }) => [prompt, choices.map(({ words }) => words)])).toEqual([
      ['How well do you know it?', ['Learning it', 'Comfortable', 'Strong', 'I teach it']],
      // Never a span past the resume's.
      ['How long?', ['Under a year', '1 to 2 years']],
      ['A story that shows it?', ['Crossed in fog on radar alone', NO_STORY]],
    ]);
    expect(asks.every(({ many }) => !many)).toBe(true);
    expect(asks.map(({ picked, note }) => [picked, note])).toEqual([
      [undefined, undefined],
      [['1 to 2 years'], '2 years on your resume'],
      [undefined, undefined],
    ]);
    expect(lineLabel).toBe('In your own words (optional)');
  });

  it('leaves out how long where the resume can’t date it, and the story where none shows it', () => {
    const { asks } = skillAsks({ skill: 'sonar', stories: [] });

    expect(asks.map(({ id }) => id)).toEqual(['level']);
    expect(asks[0]?.picked).toBeUndefined();
    expect(skillAsks({ skill: 'radar', months: 5, stories: [] }).asks[1]).toMatchObject({
      choices: [{ words: 'Under a year' }],
      picked: ['Under a year'],
      note: 'Under a year on your resume',
    });
  });

  it('offers only stories under this profile, never private, three at most', () => {
    const many = [1, 2, 3, 4].map((at) =>
      story(`m${String(at)}`, { label: `Radar watch ${String(at)}`, updatedAt: at }),
    );

    expect(storiesShowing('radar', many, 'p1')).toEqual([
      'Radar watch 4',
      'Radar watch 3',
      'Radar watch 2',
    ]);
    expect(storiesShowing('radar', stories, 'p2')).toContain('Radar on the cargo run');
  });

  it('offers each label once, and never one that reads as “None”', () => {
    const alike = [
      story('d1', { label: 'Radar drill', updatedAt: 6 }),
      story('d2', { label: 'radar drill', updatedAt: 5 }),
      story('d3', { label: 'None', words: 'Kept the radar running', updatedAt: 4 }),
      story('d4', { label: 'Radar on the night ferry', updatedAt: 3 }),
      story('d5', { label: 'Radar in a squall', updatedAt: 2 }),
    ];

    expect(storiesShowing('radar', alike, 'p1')).toEqual([
      'Radar drill',
      'Radar on the night ferry',
      'Radar in a squall',
    ]);
  });
});

describe('the skill check’s draft', () => {
  const facts = { skill: 'radar', months: 24, stories: ['Crossed in fog on radar alone'] };

  it('says the level, how long and a story, then their line', () => {
    const draft = skillDraft(
      { level: ['Strong'], long: ['1 to 2 years'], story: ['Crossed in fog on radar alone'] },
      'Mostly on night crossings',
      facts,
    );

    expect(draft).toBe(
      'I know radar well. I’ve worked with it for 2 years. One example: crossed in fog on radar alone. Mostly on night crossings.',
    );
    // Typed small, their line still starts its sentence with a capital.
    expect(
      skillDraft(
        { level: ['Strong'], long: ['1 to 2 years'], story: ['Crossed in fog on radar alone'] },
        'mostly on night crossings',
        facts,
      ),
    ).toBe(draft);
  });

  it('puts the story picked into its sentence in lower case, "A" too, but keeps "I" and an acronym', () => {
    // As the chips show them, with a capital.
    const draft = (story: string) =>
      skillDraft({ story: [story] }, '', { skill: 'radar', stories: [story] });
    expect(draft('A ferry rescue in fog')).toBe('One example: a ferry rescue in fog.');
    expect(draft('I steered by radar alone')).toBe('One example: I steered by radar alone.');
    expect(draft('VHF calls through the night')).toBe('One example: VHF calls through the night.');
  });

  it('writes from the span picked already alone, and nothing from nothing', () => {
    expect(skillDraft({ long: ['1 to 2 years'] }, '', facts)).toBe(
      'I’ve worked with radar for 2 years.',
    );
    expect(skillDraft({ story: [NO_STORY] }, '  ', facts)).toBe('');
  });

  it('says the resume’s own years for its span, and a shorter span in its own words', () => {
    expect(skillDraft({ long: ['Under a year'] }, '', facts)).toBe(
      'I’ve worked with radar for under a year.',
    );
    expect(skillDraft({ long: ['1 to 2 years'] }, '', { ...facts, months: 13 })).toBe(
      'I’ve worked with radar for 1 year.',
    );
    expect(skillDraft({ long: ['Under a year'] }, '', { ...facts, months: 5 })).toBe(
      'I’ve worked with radar for under a year.',
    );
  });

  it('never claims a span past the resume’s, nor years it can’t date', () => {
    expect(skillDraft({ level: ['Comfortable'], long: ['6 years or more'] }, '', facts)).toBe(
      'I’m comfortable with radar.',
    );
    expect(skillDraft({ long: ['Under a year'] }, '', { skill: 'sonar', stories: [] })).toBe('');
  });
});
