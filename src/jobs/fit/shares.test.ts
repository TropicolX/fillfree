import { describe, expect, it } from 'vitest';
import { keyOf, wordsOf, type Term } from './asks';
import { countedTerms, shareOf, wordShares } from './shares';

const term = (shown: string, weight: number, asked = true): Term => ({
  key: keyOf(wordsOf(shown)),
  shown,
  weight,
  asked,
});

describe('what each word a posting asks for earns', () => {
  it('is its terms’ weight, shared evenly, in whole numbers', () => {
    expect(
      wordShares({ terms: [term('Route planning', 3), term('Sonar', 0.5), term('Crew plans', 1)] }),
    ).toEqual(
      new Map([
        ['route', 36],
        ['planning', 36],
        ['sonar', 12],
        ['crew', 12],
        ['plan', 12],
      ]),
    );
    // Seven words of a weight of 1: 24 can't be shared evenly.
    expect(shareOf({ weight: 1 }, 7)).toBe(3);
  });

  it('is said once for a word in several terms, or twice in one', () => {
    const terms = [term('Route planning', 1), term('Route maps', 1), term('Harbour-to-harbour', 1)];
    expect(wordShares({ terms })).toEqual(
      new Map([
        ['route', 24],
        ['planning', 12],
        ['map', 12],
        ['harbour', 24],
      ]),
    );
  });

  it('is of the terms it asks for, where it says what it asks', () => {
    const [asked, told] = [term('Sonar', 1), term('Tides', 1, false)];
    expect(countedTerms([told, asked])).toEqual([asked]);
    expect(countedTerms([told])).toEqual([told]);
    expect(wordShares({ terms: [told, asked] })).toEqual(new Map([['sonar', 24]]));
  });
});
