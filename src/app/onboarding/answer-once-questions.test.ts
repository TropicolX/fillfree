import { describe, expect, it } from 'vitest';
import type { Standing } from '../../bank/standing';
import { howAnswered, MORE, stillToAnswer } from './answer-once-questions';

/* What's still to answer on "answer once", for its list, and how much is, for Settings' count. */

const NOTHING = { saved: [], later: [], workIn: null };

describe('what’s still to answer on “answer once”', () => {
  it('is where they can work, each question in the step’s order, and the four of MORE as one', () => {
    expect(stillToAnswer(NOTHING)).toEqual([
      'work',
      'elsewhere',
      'moving',
      'start',
      'salary',
      'gender',
      'ethnicity',
      'disability',
      'veteran',
      'more',
    ]);
  });

  it('leaves out what’s answered and what’s left for a form, where they can work too', () => {
    const saved: Standing[] = [
      { topic: 'moving', choice: 'yes' },
      { topic: 'ethnicity', choice: 'not-say' },
    ];

    expect(stillToAnswer({ saved, later: ['work', 'elsewhere', 'salary'], workIn: null })).toEqual([
      'start',
      'gender',
      'disability',
      'veteran',
      'more',
    ]);
    expect(stillToAnswer({ saved: [], later: [], workIn: ['GB'] })).not.toContain('work');
  });

  it('asks the four of MORE each on its own once one is answered or left on its own, or their card is opened', () => {
    const later = ['elsewhere', 'moving', 'start', 'salary', 'gender', 'ethnicity'];
    const done = { saved: [], later: [...later, 'disability', 'veteran'], workIn: [] };

    expect(stillToAnswer(done)).toEqual(['more']);
    expect(stillToAnswer(done, true)).toEqual(MORE);
    expect(
      stillToAnswer({
        ...done,
        saved: [{ topic: 'religion', choice: 'none' }] satisfies Standing[],
      }),
    ).toEqual(['orientation', 'transgender', 'pronouns']);
    // One left on its own card means their cards were opened.
    expect(stillToAnswer({ ...done, later: [...done.later, 'orientation'] })).toEqual([
      'transgender',
      'religion',
      'pronouns',
    ]);
    // Left for a form, all four, they're done with here.
    expect(stillToAnswer({ ...done, later: [...done.later, ...MORE] })).toEqual([]);
  });
});

describe('how many of “answer once” are answered', () => {
  it('counts where they can work as one of thirteen, and what’s left for a form on its own', () => {
    expect(howAnswered(NOTHING)).toEqual({ answered: 0, later: 0, of: 13 });
    // Somewhere they can work, or nowhere yet: both are an answer.
    expect(howAnswered({ ...NOTHING, workIn: [] })).toEqual({ answered: 1, later: 0, of: 13 });

    const saved: Standing[] = [
      { topic: 'moving', choice: 'yes' },
      { topic: 'religion', choice: 'none' },
    ];
    expect(howAnswered({ saved, later: ['work', 'salary', 'pronouns'], workIn: null })).toEqual({
      answered: 2,
      later: 3,
      of: 13,
    });
  });

  it('counts one answered after it was left as answered, and only that', () => {
    const saved: Standing[] = [{ topic: 'moving', choice: 'yes' }];
    expect(howAnswered({ saved, later: ['moving', 'work'], workIn: ['GB'] })).toEqual({
      answered: 2,
      later: 0,
      of: 13,
    });
  });
});
