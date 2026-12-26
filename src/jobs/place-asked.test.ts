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
      parts: [],
      words: ['leeds'],
    });
    expect(placeAsked('Northern Ireland').countries).toEqual([
      { code: 'GB', words: ['northern', 'ireland'], part: true },
    ]);
    expect(placeAsked('Britain').countries).toEqual([
      { code: 'GB', words: ['britain'], part: false },
    ]);
  });

  it('reads a part of the world as its countries, “in” and “the” before it as no place’s', () => {
    const part = (where: string) => {
      const { countries, parts, words } = placeAsked(where);
      expect([countries, words]).toEqual([[], []]);
      return parts.map((each) => [...each.countries].join(' '));
    };
    expect(part('Asia')).toEqual([
      'BD BN BT CN HK ID IN JP KH KR LA LK MM MN MO MV MY NP PH PK SG TH TL TW VN',
    ]);
    expect(part('the european union')).toEqual(part('EU'));
    expect(part('Asia Pacific')).toEqual(part('apac'));
    expect(part('middle east or asia')).toEqual([...part('Middle East'), ...part('Asia')]);
    expect(part('anywhere')).toEqual(['']);
    expect(part('worldwide')).toEqual(['']);

    expect(read('the Nordics')).toEqual([['SE', 'NO', 'DK', 'FI'], []]);
    expect(read('Benelux and Germany')).toEqual([['BE', 'NL', 'LU', 'DE'], []]);
    expect(read('remote in Germany')).toEqual([['DE'], ['remote']]);
    expect(read('South Africa')).toEqual([['ZA'], []]);
    // One whose name only has it isn't it.
    expect(placeAsked('European').parts).toHaveLength(1);
    expect(placeAsked('Europea')).toEqual({ countries: [], parts: [], words: ['europea'] });
    expect(placeAsked('New Europe').parts).toEqual([]);
  });

  it('leaves a name still being typed as its words', () => {
    expect(read('united k')).toEqual([[], ['united', 'k']]);
    expect(read('in')).toEqual([[], ['in']]);
    expect(read('united kingdom')).toEqual([['GB'], []]);
  });
});
