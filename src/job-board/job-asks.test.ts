import { describe, expect, it } from 'vitest';
import type { PostingAsks, Term } from '../jobs/fit/asks';
import { wordShares } from '../jobs/fit/shares';
import { keptOf, sharesOf } from './job-asks';

const term = (key: string, weight: number, asked = true): Term => ({
  ...{ key, shown: key, weight, asked },
});
const ASKS: PostingAsks = {
  title: ['harbour', 'pilot'],
  terms: [term('route planning', 3), term('sonar', 1.5), term('ci/cd', 2), term('3.5', 2)],
  languages: ['Danish'],
};

describe('what the board keeps of what a posting asks', () => {
  it('is each word by what it earns, without the phrases it’s in', () => {
    const terms = [...ASKS.terms, term('tide', 1, false)];
    expect(keptOf({ ...ASKS, terms, years: 3, degree: 'bachelor' })).toStrictEqual({
      ...{ years: 3, degree: 'bachelor', languages: ['Danish'] },
      words: '36 route planning sonar\n48 ci/cd 3.5',
    });
    // Of what it doesn't say, nothing.
    expect(keptOf({ ...ASKS, terms: [] })).toStrictEqual({ languages: ['Danish'], words: '' });
  });

  it('earns what the posting does, as does one kept with its phrases', () => {
    const shares = wordShares(ASKS);
    expect([shares.get('route'), shares.get('3.5')]).toEqual([36, 48]);
    expect(sharesOf(keptOf(ASKS))).toEqual(shares);
    expect(sharesOf(ASKS)).toEqual(shares);
    expect([sharesOf(keptOf({ ...ASKS, terms: [] })), sharesOf(undefined)]).toEqual([
      ...[new Map(), new Map()],
    ]);
  });
});
