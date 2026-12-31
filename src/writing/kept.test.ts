import { describe, expect, it } from 'vitest';
import { shareOf, stemsOf } from './kept';

/* How much of what they gave a draft still tells (SPEC 4.14), on made-up facts. */

describe('the words that carry a fact', () => {
  it('are each by their stem, without the ones any story has', () => {
    expect([...stemsOf('We didn’t miss it, and the crew’s ramps were drying')]).toEqual([
      'miss',
      'crew',
      'ramp',
      'dry',
    ]);
    expect([...stemsOf('It\x27s 40 of us, and we didn\x27t salt it')]).toEqual(['40', 'salt']);
    expect([...stemsOf('')]).toEqual([]);
  });
});

describe('how much of a fact a draft has', () => {
  const fact = 'I salted the ramp and missed my break.';

  it('is all of it, part or none, whatever form its words take', () => {
    expect(shareOf(fact, 'I was salting the ramps, so I’d miss the breaks.')).toBe(1);
    expect(shareOf(fact, 'I put salt on the ramp.')).toBe(0.5);
    expect(shareOf(fact, 'The ferry was late.')).toBe(0);
  });

  it('is all of one that says nothing to keep', () => {
    expect(shareOf('It was what it was', 'The ferry was late.')).toBe(1);
  });
});
