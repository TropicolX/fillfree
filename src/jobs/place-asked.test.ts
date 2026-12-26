import { describe, expect, it } from 'vitest';
import { placeAsked } from './place-asked';

/* What's typed in "Where" on the Jobs page, read as the countries it names and the words left. */

/** The countries' codes, and the words left. */
const read = (where: string) => {
  const { countries, words } = placeAsked(where);
  return [countries.map(({ code }) => code), words];
};

describe('what “Where” asks for', () => {
  it('reads a country by any name it goes by, in any case, and the words round it', () => {
    expect(read('Germany')).toEqual([['DE'], []]);
    expect(read('the netherlands')).toEqual([['NL'], []]);
    expect(read('leeds, UK')).toEqual([['GB'], ['leeds']]);
    expect(read('Remote (USA)')).toEqual([['US'], ['remote']]);
    expect(read('remote us')).toEqual([['US'], ['remote']]);
    expect(read('Côte d’Ivoire')).toEqual([['CI'], []]);
    expect(read('Malmö')).toEqual([[], ['malmo']]);
    expect(read('  ')).toEqual([[], []]);
  });

  it('takes the longer name over one inside it, and none after “new” that isn’t its own', () => {
    expect(read('South Sudan')).toEqual([['SS'], []]);
    expect(read('New Zealand')).toEqual([['NZ'], []]);
    expect(read('New Mexico')).toEqual([[], ['new', 'mexico']]);
    expect(read('New South Wales')).toEqual([[], ['new', 'south', 'wales']]);
    expect(read('United States of America')).toEqual([['US'], []]);
    expect(read('Trinidad & Tobago')).toEqual([['TT'], []]);
  });

  it('reads several countries, and nothing in the words that join them', () => {
    expect(read('Sweden, Norway/Denmark')).toEqual([['SE', 'NO', 'DK'], []]);
    expect(read('Sweden or Germany and Norway')).toEqual([['SE', 'DE', 'NO'], []]);
    // With one country, each word is a place's own.
    expect(read('Germany or')).toEqual([['DE'], ['or']]);
  });

  it('reads a part of a country as that, and names no other country in it', () => {
    expect(placeAsked('leeds, England')).toEqual({
      countries: [{ code: 'GB', words: ['england'], part: true }],
      words: ['leeds'],
    });
    expect(placeAsked('Northern Ireland').countries).toEqual([
      { code: 'GB', words: ['northern', 'ireland'], part: true },
    ]);
    expect(placeAsked('Britain').countries).toEqual([
      { code: 'GB', words: ['britain'], part: false },
    ]);
  });

  it('leaves a name still being typed as its words', () => {
    expect(read('united k')).toEqual([[], ['united', 'k']]);
    expect(read('united kingdom')).toEqual([['GB'], []]);
  });
});
