import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import { storiesShowing } from '../panel/skill-check';
import { storyPractised } from './told';

describe('a story kept in interview practice', () => {
  it('is named by its first fact, so the side panel’s skill check can offer it', () => {
    const fields = storyPractised(
      'Tell me about a time you had to learn something quickly.',
      '  I relearned celestial navigation for the night crossing, and it took 2 weeks.  ',
      ['relearned celestial navigation', 'took 2 weeks'],
    );
    expect(fields).toEqual({
      label: 'relearned celestial navigation',
      words: 'I relearned celestial navigation for the night crossing, and it took 2 weeks.',
      where: null,
      taps: [],
      facts: [
        { id: 'heard-1', text: 'relearned celestial navigation', confirmed: true },
        { id: 'heard-2', text: 'took 2 weeks', confirmed: true },
      ],
      // On its question's theme, for the Stories page's coverage.
      questionKinds: ['a-time-when', 'learning'],
    });

    const kept = BankEntry.parse({
      id: 's1',
      createdAt: 1,
      updatedAt: 1,
      profileId: null,
      shelf: 'stories',
      ...fields,
    });
    expect(storiesShowing('Celestial navigation', [kept], null)).toEqual([
      // As the Stories page shows it, with a capital.
      'Relearned celestial navigation',
    ]);
  });
});
