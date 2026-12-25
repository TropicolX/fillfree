import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES } from '../../src/bank/standing';
import { plain } from '../../src/engine/fit';
import { BY_COUNTRY, countriesOfTownsIn, countryOfTown } from './towns';

const TOWNS = Object.values(BY_COUNTRY).flatMap((towns) => towns.split('|'));

describe('the towns', () => {
  it('are each in one real country, once, in the letters they’re looked up by', () => {
    expect(Object.keys(BY_COUNTRY).filter((code) => !COUNTRY_CODES.includes(code))).toEqual([]);
    expect(TOWNS.filter((town, index) => TOWNS.indexOf(town) !== index)).toEqual([]);
    expect(TOWNS.filter((town) => plain(town) !== town)).toEqual([]);
  });

  it('are found however they’re written, and only by their whole name', () => {
    expect(['Kraków', 'KRAKOW', 'Cracow'].map(countryOfTown)).toEqual(['PL', 'PL', 'PL']);
    expect(countryOfTown('East London')).toBeUndefined();
  });

  it('are found among other words, the longest first and never inside one', () => {
    expect(countriesOfTownsIn('9th arrondissement of Paris')).toEqual(['FR']);
    expect(countriesOfTownsIn('South San Francisco or Oslo')).toEqual(['US', 'NO']);
    expect(countriesOfTownsIn('Parisian Oslofjord')).toEqual([]);
    // Two letters are too few to be sure of.
    expect(countriesOfTownsIn('La Rochelle')).toEqual([]);
  });
});
