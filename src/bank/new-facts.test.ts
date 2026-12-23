import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { BankEntry } from './entry';
import { knownOf, newFacts, typedOf } from './new-facts';

/* New facts in what a made-up deck officer wrote (SPEC 4.14's passive capture), found in code. */

const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Harbour work',
  summary: 'Deck officer on the night ferries.',
  experience: [
    {
      id: 'j1',
      company: 'Harbour Ferries',
      title: 'Deck officer',
      start: '2021',
      end: null,
      current: true,
      highlights: ['Trained three new deckhands on the radar'],
    },
  ],
  projects: [
    { id: 'pr1', name: 'Tide tables', highlights: ['Built 3 tide-table apps for the harbour'] },
  ],
  education: [
    {
      id: 'e1',
      institution: 'Harbour College',
      highlights: ['Ran 2 night-navigation clubs'],
    },
  ],
});

const story = BankEntry.parse({
  id: 's1',
  createdAt: 1,
  updatedAt: 1,
  profileId: null,
  shelf: 'stories',
  label: 'Crossed in fog',
  words: 'We brought the ferry in through fog with two engines down.',
});

const known = knownOf(profile, [story]);

describe('new facts in what they wrote', () => {
  it('finds a sentence where they did something with a figure, as they wrote it', () => {
    expect(newFacts('I like the sea. I mentored two juniors on the night watch.', known)).toEqual([
      'I mentored two juniors on the night watch',
    ]);
    expect(newFacts('Last winter my team cut the boarding wait by half', known)).toEqual([
      'Last winter my team cut the boarding wait by half',
    ]);
    expect(newFacts('We grew the crossings to 40 a day.\nI wrote 3 safety drills.', known)).toEqual(
      ['We grew the crossings to 40 a day', 'I wrote 3 safety drills'],
    );
  });

  it('finds none where it has no result, no figure, or not them', () => {
    // No figure, no result, and someone else's doing.
    expect(newFacts('I fixed the radar on my own.', known)).toEqual([]);
    expect(newFacts('I spent two years on the ferries.', known)).toEqual([]);
    expect(newFacts('The company grew to 40 boats.', known)).toEqual([]);
    expect(newFacts('Two.', known)).toEqual([]);
    // "The one" and "one day" count nothing.
    expect(newFacts('I was the one who fixed the radar.', known)).toEqual([]);
    expect(newFacts('One day I led the night watch.', known)).toEqual([]);
  });

  it('reads a number in words only as a whole word, in any language', () => {
    // "Tenía" holds "ten", but no figure: a crew named so is no count of anything.
    expect(newFacts('I trained the Tenía crew on the night run.', known)).toEqual([]);
    expect(newFacts('I trained ten deckhands on the night run.', known)).toEqual([
      'I trained ten deckhands on the night run',
    ]);
  });

  it('finds none already on their resume or in their bank, however it’s written', () => {
    expect(newFacts('I trained three new deckhands on the radar!', known)).toEqual([]);
    expect(newFacts('we brought the ferry in through fog, with two engines down', known)).toEqual(
      [],
    );
  });

  it('knows its projects and schooling too, and only whole words of a line', () => {
    expect(newFacts('I built 3 tide-table apps for the harbour.', known)).toEqual([]);
    expect(newFacts('I ran 2 night-navigation clubs.', known)).toEqual([]);
    // "by 3" isn't the known "by 30%", and two known lines don't run together.
    const costs = knownOf(undefined, [
      BankEntry.parse({ ...story, id: 's2', words: 'We cut costs by 30% in a year.' }),
    ]);
    expect(newFacts('We cut costs by 3', costs)).toEqual(['We cut costs by 3']);
    const two = knownOf(undefined, [
      BankEntry.parse({ ...story, id: 's3', label: 'I led', words: '4 drills each month' }),
    ]);
    expect(newFacts('I led 4 drills', two)).toEqual(['I led 4 drills']);
  });

  it('never offers one with an email or a web address, and each once', () => {
    expect(newFacts('I sent 20 notes to crew@example.com', known)).toEqual([]);
    expect(newFacts('I led 4 drills. I led 4 drills.', known)).toEqual(['I led 4 drills']);
  });

  it('never offers one longer than the bank keeps a fact, so it’s kept as written', () => {
    // 34 words, but 204 characters: the bank keeps 200.
    const long =
      'I trained 4 new deckhands on the radar, the chart plotter, the mooring winches, the ' +
      'fire pumps, the lifeboat davits, the ballast controls, the bow thrusters and the ' +
      'emergency steering gear over the winter';
    expect(long.length).toBeGreaterThan(200);
    expect(newFacts(long, known)).toEqual([]);
  });
});

describe('what they typed of a draft', () => {
  const draft = 'I make a list, as a habit. My team cut the wait by half.';

  it('is their line, and each sentence they changed or added', () => {
    expect(
      typedOf(
        'I make a list, as a habit. My team cut the wait by a third. I led 3 drills.',
        draft,
        'a list',
      ),
    ).toBe('a list\nMy team cut the wait by a third\nI led 3 drills');
  });

  it('is only their line where they used the draft as it was, however it’s spaced', () => {
    expect(typedOf('I make a list,  as a habit.\nMy team cut the wait by half!', draft, '')).toBe(
      '',
    );
  });
});
