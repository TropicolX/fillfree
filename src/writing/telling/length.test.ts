import { describe, expect, it } from 'vitest';
import type { Rule } from '../../questions/rules';
import { lengthFor } from './length';

/* How long an answer runs (SPEC 4.14: "Code sets the length from the question and the box"). */

const words = (count: number) => Array.from({ length: count }, () => 'salt').join(' ');
const asked = (facts: number, ...rules: readonly Rule[]) => lengthFor([words(facts)], rules);

describe('how long an answer runs', () => {
  it('is from what they gave: enough to say it with a thought beside it', () => {
    expect(lengthFor([words(12), words(15), words(18)], [])).toEqual([50, 70]);
  });

  it('is an answer’s length however little they gave, and what a box gets however much', () => {
    expect(asked(6)).toEqual([40, 56]);
    expect(asked(80)).toEqual([90, 120]);
    // Told at length by them, it keeps more.
    expect(asked(200)).toEqual([128, 160]);
  });

  it('is theirs and a thought more where they told it in their own words', () => {
    const told = (facts: number, ...rules: readonly Rule[]) =>
      lengthFor([words(facts)], rules, true);
    expect(told(87)).toEqual([84, 105]);
    expect(told(50)).toEqual([50, 70]);
    // Still an answer's length where they said little, and no more than anybody types.
    expect(told(6)).toEqual([40, 56]);
    expect(told(200)).toEqual([128, 160]);
    // And never over what the form asks.
    expect(told(87, { kind: 'most-words', count: 60 })).toEqual([43, 54]);
  });

  it('is less in a small box, by its characters', () => {
    const [least, most] = asked(45, { kind: 'most-characters', count: 300 });
    expect([least, most]).toEqual([36, 45]);
    expect(asked(45, { kind: 'most-characters', count: 4000 })).toEqual(asked(45));
  });

  it('keeps under a question’s most and over its fewest, with room to spare', () => {
    expect(asked(45, { kind: 'most-words', count: 50 })).toEqual([36, 45]);
    expect(asked(45, { kind: 'fewest-words', count: 150 })).toEqual([156, 195]);
    const both: Rule[] = [
      { kind: 'fewest-words', count: 100 },
      { kind: 'most-words', count: 120 },
    ];
    expect(asked(45, ...both)).toEqual([100, 110]);
    // A box too small for the fewest asked for gets what fits it.
    const small: Rule[] = [
      { kind: 'fewest-words', count: 100 },
      { kind: 'most-characters', count: 300 },
    ];
    expect(asked(45, ...small)).toEqual([36, 45]);
    // One that only just fits them gets no less than was asked for.
    const [fewest] = both;
    expect(asked(45, ...(fewest ? [fewest] : []), { kind: 'most-characters', count: 640 })).toEqual(
      [100, 103],
    );
  });

  it('is what a number of sentences holds', () => {
    expect(asked(45, { kind: 'most-sentences', count: 1 })).toEqual([20, 25]);
    expect(asked(200, { kind: 'most-sentences', count: 2 })).toEqual([40, 50]);
    expect(asked(45, { kind: 'most-sentences', count: 5 })).toEqual(asked(45));
    expect(asked(45, { kind: 'fewest-sentences', count: 10 })).toEqual([124, 156]);
    // But no fewer words than were asked for, as a sentence can run a little longer.
    for (const [sentences, words, length] of [
      [4, 100, [100, 110]],
      [2, 50, [50, 55]],
      [3, 100, [100, 110]],
      [5, 100, [100, 125]],
    ] as const)
      expect(
        asked(
          45,
          { kind: 'fewest-words', count: words },
          { kind: 'most-sentences', count: sentences },
        ),
      ).toEqual(length);
  });

  it('is always at least a word, and never more at the least than at the most', () => {
    for (const count of [1, 5, 20])
      for (const rule of ['most-words', 'most-characters'] as const) {
        const [least, most] = asked(45, { kind: rule, count });
        expect(least).toBeGreaterThan(0);
        expect(most).toBeGreaterThan(least);
      }
  });
});
