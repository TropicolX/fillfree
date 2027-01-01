import { describe, expect, it } from 'vitest';
import { BankEntry, type Steps } from './entry';
import { asTold, given, ownWriting, stepsOf } from './steps';

/* A story told by tapping (SPEC 4.14), on a made-up deckhand's night. */

const STEPS: Steps = {
  started: { words: 'The ramp was iced over and the ferry was due', by: 'tap' },
  did: { words: 'i salted it myself. Then I rang the bridge', by: 'them' },
  ended: { words: 'They held it ten minutes, and nobody minded!', by: 'tap' },
};
const TOLD =
  'The ramp was iced over and the ferry was due. i salted it myself. Then I rang the bridge. They held it ten minutes, and nobody minded!';

const entry = (fields: Record<string, unknown> = {}) =>
  BankEntry.parse({
    id: 's1',
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    words: TOLD,
    steps: STEPS,
    ...fields,
  });

describe('a story told by tapping', () => {
  it('is its steps in order, as one telling', () => {
    expect(asTold(STEPS)).toBe(TOLD);
    expect(given(STEPS).map(({ step, by }) => [step, by])).toEqual([
      ['started', 'tap'],
      ['did', 'them'],
      ['ended', 'tap'],
    ]);
  });

  it('is only the steps they gave', () => {
    const skipped = { ...STEPS, did: null };
    expect(given(skipped).map(({ step }) => step)).toEqual(['started', 'ended']);
    expect(asTold({ started: null, did: null, ended: null })).toBe('');
  });

  it('is kept with its steps, and is the person’s own telling once its words are changed', () => {
    expect(stepsOf(entry())).toEqual(STEPS);
    // As it's typed, with what a box leaves at the end of it.
    const typed = { ...STEPS, did: { words: ' I salted it myself.\n', by: 'them' as const } };
    const kept = entry({ steps: typed, words: asTold(typed) });
    expect(kept.words).toContain('due. I salted it myself. They');
    expect(stepsOf(kept)?.did?.words).toBe('I salted it myself.');
    expect(ownWriting(kept)).toBe('I salted it myself.');
    expect(stepsOf(entry({ words: `${TOLD} It was freezing.` }))).toBeUndefined();
    expect(stepsOf(entry({ steps: undefined }))).toBeUndefined();
    // Nobody else says a step, so a file that has one saying so is refused.
    const byTheirAI = { ...STEPS, did: { words: 'I salted it', by: 'their AI' } };
    expect(() => entry({ steps: byTheirAI })).toThrow();
    expect(
      stepsOf(entry({ shelf: 'answers', question: 'Why?', category: 'general' })),
    ).toBeUndefined();
  });

  it('has only what they said themselves as their writing', () => {
    expect(ownWriting(entry())).toBe('i salted it myself. Then I rang the bridge.');
    const taps = { ...STEPS, did: { words: 'I salted it', by: 'tap' as const } };
    expect(ownWriting(entry({ steps: taps, words: asTold(taps) }))).toBe('');
    // Any other entry's words are all theirs, as is one they've written over.
    expect(ownWriting(entry({ steps: undefined }))).toBe(TOLD);
    expect(ownWriting(entry({ words: 'I salted the ramp.' }))).toBe('I salted the ramp.');
  });
});
