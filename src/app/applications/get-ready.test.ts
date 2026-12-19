import { describe, expect, it } from 'vitest';
import { readyHeadWords, readyOf, readySteps, readyWords } from './get-ready';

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

  it('says how many of its steps are done from none, counting only those it gives', () => {
    expect(readyWords(readySteps(true), [])).toBe('Get ready, 0 of 6 done');
    expect(readyWords(readySteps(true), ['stories', 'posting'])).toBe('Get ready, 2 of 6 done');
    // The call ticked, then gone from the event: neither counted nor given.
    expect(readyWords(readySteps(false), ['call', 'sent'])).toBe('Get ready, 1 of 5 done');
    expect(readyWords(readySteps(false), ['call'])).toBe('Get ready, 0 of 5 done');
  });

  it('counts an interview’s steps as its card does, with the call’s and theirs', () => {
    const own = [{ id: 'own-1', words: 'Print the chart' }];
    const at = { place: 'Brightwater pilot station', ready: ['posting'] };
    expect(readyOf(at)).toEqual({ done: 1, of: 5 });
    // A call apart from its place, or a place that's a call.
    expect(readyOf({ ...at, call: 'https://meet.example/pilot' })).toEqual({ done: 1, of: 6 });
    expect(readyOf({ ...at, place: 'https://meet.example/pilot' })).toEqual({ done: 1, of: 6 });
    expect(readyOf({ ...at, own, ready: ['own-1', 'call'] })).toEqual({ done: 1, of: 6 });
    expect(readyOf({ place: '' })).toEqual({ done: 0, of: 5 });
  });

  it('says on the head how far the next one’s steps have come, then that they’re ready', () => {
    expect(readyHeadWords({ done: 0, of: 5 })).toBe('0 of 5 done to get ready');
    expect(readyHeadWords({ done: 4, of: 6 })).toBe('4 of 6 done to get ready');
    expect(readyHeadWords({ done: 6, of: 6 })).toBe('Ready for it');
  });
});
