import { describe, expect, it } from 'vitest';
import { readySteps, readyWords } from './get-ready';

/* "Get ready"'s steps and what its toggle says. */

describe('“Get ready”', () => {
  it('gives its steps in their order, “Test the call link” only where there’s a call', () => {
    expect(readySteps(true).map(({ words }) => words)).toEqual([
      'Read the posting again',
      'Reread what you sent them',
      'Look up who you’re meeting',
      'Pick two stories that fit',
      'Write two questions to ask them',
      'Test the call link',
    ]);
    expect(readySteps(false).map(({ id }) => id)).toEqual([
      'posting',
      'sent',
      'people',
      'stories',
      'questions',
    ]);
  });

  it('says how many of its steps are done once one is, counting only those it gives', () => {
    expect(readyWords(readySteps(true), [])).toBe('Get ready');
    expect(readyWords(readySteps(true), ['stories', 'posting'])).toBe('Get ready, 2 of 6 done');
    // The call ticked, then gone from the event: neither counted nor given.
    expect(readyWords(readySteps(false), ['call', 'sent'])).toBe('Get ready, 1 of 5 done');
    expect(readyWords(readySteps(false), ['call'])).toBe('Get ready');
  });
});
