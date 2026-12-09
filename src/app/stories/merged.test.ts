import { describe, expect, it } from 'vitest';
import { FACTS_MOST } from './edited';
import { clashesOf, clashKey, merged, mergeInto, type MergedParts } from './merged';

/* A made-up deck officer who told the night crossing in fog twice. */

const NOTHING: MergedParts = {
  profileId: null,
  label: '',
  words: '',
  facts: [],
  taps: [],
  when: null,
  where: null,
  questionKinds: [],
  people: [],
  exactFigures: false,
  private: false,
  uses: [],
};

const FOG: MergedParts = {
  ...NOTHING,
  label: 'Crossed in fog',
  words: 'We lost the radar halfway over.',
  facts: [
    { id: 'heard-1', text: 'two engines down', confirmed: true },
    { id: 'heard-2', text: 'led 4 deckhands on the bow', confirmed: true },
  ],
  taps: ['Everyone home safe'],
  when: { start: '2023-11', end: null },
  where: { kind: 'job', name: 'Harbour Ferries' },
  questionKinds: ['a-time-when', 'lead'],
  uses: [{ applicationId: 'app-2', at: 40 }],
};

const AGAIN: MergedParts = {
  ...NOTHING,
  label: 'The night the engines went',
  words: 'Both engines cut out off the point.',
  facts: [{ id: 'f1', text: 'a pilot boat met us at the breakwater', confirmed: true }],
  taps: ['Docked late'],
  when: { start: '2023', end: null },
  where: { kind: 'job', name: 'Island Lines' },
  questionKinds: ['a-time-when', 'helping'],
  uses: [{ applicationId: 'app-1', at: 10 }],
};

/** Some facts with no numbers, so none clash: "passed the a mark", "passed the b mark"… */
const marks = (from: number, count: number, confirmed: boolean) =>
  Array.from({ length: count }, (_, at) => ({
    id: `m-${String(from + at)}`,
    text: `passed the ${'abcdefghijklmnopqrstuvwxyz'.charAt((from + at) % 26)}${'xyz'.charAt(Math.floor((from + at) / 26))} mark`,
    confirmed,
  }));

/** The story a merge makes, where it makes one. */
function storyOf(result: ReturnType<typeof merged>): MergedParts {
  if (result.kind !== 'merged') throw new Error(`Not merged: ${result.kind}`);
  return result.story;
}

describe('two stories made one', () => {
  it('keeps its own name, place and time, and takes in the other’s words, facts, endings, themes and uses', () => {
    expect(storyOf(merged(FOG, AGAIN, {}))).toEqual({
      profileId: null,
      label: 'Crossed in fog',
      words: 'We lost the radar halfway over.\n\nBoth engines cut out off the point.',
      facts: [
        { id: 'heard-1', text: 'two engines down', confirmed: true },
        { id: 'heard-2', text: 'led 4 deckhands on the bow', confirmed: true },
        { id: 'f1', text: 'a pilot boat met us at the breakwater', confirmed: true },
      ],
      taps: ['Everyone home safe', 'Docked late'],
      when: { start: '2023-11', end: null },
      where: { kind: 'job', name: 'Harbour Ferries' },
      questionKinds: ['a-time-when', 'lead', 'helping'],
      people: [],
      exactFigures: false,
      private: false,
      uses: [
        { applicationId: 'app-1', at: 10 },
        { applicationId: 'app-2', at: 40 },
      ],
    });
    // Where and when it happened come from the other where it has none.
    expect(storyOf(merged({ ...FOG, where: null, when: null }, AGAIN, {}))).toMatchObject({
      where: { kind: 'job', name: 'Island Lines' },
      when: { start: '2023', end: null },
    });
  });

  it('keeps a fact both tell once, confirmed where either confirmed it, and the other’s facts with ids of their own', () => {
    const kept = {
      ...FOG,
      facts: [
        { id: 'heard-1', text: 'two engines down', confirmed: false },
        { id: 'heard-2', text: '80 passengers aboard', confirmed: true },
      ],
    };
    const other = {
      ...AGAIN,
      facts: [
        { id: 'heard-1', text: 'Two engines  down', confirmed: true },
        { id: 'heard-2', text: 'a pilot boat met us', confirmed: true },
        { id: 'heard-3', text: '80 PASSENGERS aboard', confirmed: false },
      ],
    };
    expect(storyOf(merged(kept, other, {})).facts).toEqual([
      { id: 'heard-1', text: 'Two engines  down', confirmed: true },
      { id: 'heard-2', text: '80 passengers aboard', confirmed: true },
      { id: 'merged-1', text: 'a pilot boat met us', confirmed: true },
    ]);
  });

  it('asks which is right where the two say the same thing with different numbers, and keeps only that one', () => {
    const other = {
      ...AGAIN,
      facts: [
        { id: 'f1', text: 'led about 6 deckhands on the bow', confirmed: true },
        { id: 'f2', text: 'led 9 deckhands on the bow', confirmed: false },
      ],
    };
    // A fact not confirmed never reaches an answer, so it doesn't clash.
    const clashes = clashesOf(FOG, other);
    expect(clashes).toEqual([
      {
        kept: { id: 'heard-2', text: 'led 4 deckhands on the bow', confirmed: true },
        other: { id: 'f1', text: 'led about 6 deckhands on the bow', confirmed: true },
      },
    ]);
    const [clash] = clashes;
    if (clash === undefined) throw new Error('No clash');
    const key = clashKey(clash);
    expect(storyOf(merged(FOG, other, { [key]: 'other' })).facts.map(({ text }) => text)).toEqual([
      'two engines down',
      'led about 6 deckhands on the bow',
      'led 9 deckhands on the bow',
    ]);
    expect(storyOf(merged(FOG, other, { [key]: 'kept' })).facts.map(({ text }) => text)).toEqual([
      'two engines down',
      'led 4 deckhands on the bow',
      'led 9 deckhands on the bow',
    ]);
    // fillfree never picks one itself, nor takes an answer given before a fact changed.
    expect(() => merged(FOG, other, {})).toThrow();
    const changed = {
      ...other,
      facts: [{ ...clash.other, text: 'led about 7 deckhands on the bow' }],
    };
    expect(() => merged(FOG, changed, { [key]: 'other' })).toThrow();
  });

  it('is private where either was, and offered under every profile where theirs differ', () => {
    expect(storyOf(merged(FOG, { ...AGAIN, private: true }, {})).private).toBe(true);
    expect(storyOf(merged({ ...FOG, private: true }, AGAIN, {})).private).toBe(true);

    const under = (one: string | null, two: string | null) =>
      storyOf(merged({ ...FOG, profileId: one }, { ...AGAIN, profileId: two }, {})).profileId;
    expect(under('deck', 'deck')).toBe('deck');
    expect(under('deck', 'office')).toBeNull();
    expect(under('deck', null)).toBeNull();
  });

  it('lets facts not confirmed make way past the most a story keeps, and won’t merge more confirmed ones', () => {
    const facts = storyOf(
      merged({ ...FOG, facts: marks(0, 36, true) }, { ...AGAIN, facts: marks(36, 6, false) }, {}),
    ).facts;
    expect(facts).toHaveLength(FACTS_MOST);
    expect(facts.slice(36)).toEqual(marks(36, 4, false));

    expect(
      merged({ ...FOG, facts: marks(0, 39, true) }, { ...AGAIN, facts: marks(39, 2, true) }, {}),
    ).toEqual({ kind: 'too-many-facts', count: 41 });
  });

  it('tells their words once where they’re the same, and won’t merge words longer than a story keeps', () => {
    expect(storyOf(merged(FOG, { ...AGAIN, words: ` ${FOG.words}` }, {})).words).toBe(FOG.words);
    expect(storyOf(merged({ ...FOG, words: '' }, AGAIN, {})).words).toBe(AGAIN.words);
    expect(
      merged(
        { ...FOG, words: 'fog '.repeat(1_300) },
        { ...AGAIN, words: 'tide '.repeat(1_100) },
        {},
      ),
    ).toEqual({ kind: 'too-long' });
  });

  it('keeps each application once, from the first time either used it', () => {
    const uses = storyOf(
      merged(
        {
          ...FOG,
          uses: [
            { applicationId: 'app-1', at: 30 },
            { applicationId: 'app-2', at: 40 },
          ],
        },
        {
          ...AGAIN,
          uses: [
            { applicationId: 'app-1', at: 10 },
            { applicationId: 'app-3', at: 20 },
          ],
        },
        {},
      ),
    ).uses;
    expect(uses).toEqual([
      { applicationId: 'app-1', at: 10 },
      { applicationId: 'app-3', at: 20 },
      { applicationId: 'app-2', at: 40 },
    ]);
  });

  it('sends their sums as told only where both stories let them', () => {
    const exact = { ...FOG, exactFigures: true };
    expect(storyOf(merged(exact, AGAIN, {})).exactFigures).toBe(false);
    expect(storyOf(merged(exact, { ...AGAIN, exactFigures: true }, {})).exactFigures).toBe(true);
  });

  it('keeps who’s who in both, as the kept story says where both name someone', () => {
    const fog = { ...FOG, people: [{ name: 'Tunde', as: 'my manager' }] };
    const again = {
      ...AGAIN,
      people: [
        { name: 'Tunde', as: 'a colleague' },
        { name: 'Kemi', as: null },
      ],
    };
    expect(storyOf(merged(fog, again, {})).people).toEqual([
      { name: 'Tunde', as: 'my manager' },
      { name: 'Kemi', as: null },
    ]);
  });

  it('keeps the name it was shown by where it had none of its own', () => {
    expect(storyOf(merged({ ...FOG, label: '' }, AGAIN, {})).label).toBe('Two engines down');
  });
});

describe('a story merged as the bank keeps it', () => {
  const stored = (story: MergedParts, id: string) =>
    ({ ...story, id, createdAt: 1, updatedAt: 2, shelf: 'stories', source: 'spoken' }) as const;

  it('is the one merged into, by its id and where it came from, holding both', () => {
    expect(mergeInto(stored(FOG, 's5'), stored(AGAIN, 's7'), {})).toEqual({
      ...stored(FOG, 's5'),
      ...storyOf(merged(FOG, AGAIN, {})),
    });
  });

  it('changes nothing where they can’t be merged', () => {
    expect(() =>
      mergeInto(
        stored({ ...FOG, facts: marks(0, 39, true) }, 's5'),
        stored({ ...AGAIN, facts: marks(39, 2, true) }, 's7'),
        {},
      ),
    ).toThrow();
  });
});
