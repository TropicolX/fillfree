import { describe, expect, it } from 'vitest';
import type { BoardIndex } from '../../job-board/places';
import { placesFound, placesToChoose, placesWords, tickedNow } from './board-places';

const index = (places: Record<string, number>): BoardIndex => ({
  at: 1,
  jobs: 1,
  places: Object.fromEntries(
    Object.entries(places).map(([id, jobs]) => [id, { jobs, file: `${id}-1` }]),
  ),
});
const INDEX = index({
  anywhere: 90,
  AU: 30,
  CA: 40,
  DE: 60,
  emea: 80,
  EU: 85,
  FR: 20,
  GB: 70,
  IN: 50,
  NZ: 5,
  PL: 30,
  SE: 10,
  unsaid: 99,
  US: 100,
});
const ids = (places: readonly { id: string }[]) => places.map(({ id }) => id);

describe('the countries the job board’s jobs are in', () => {
  it('are every one with jobs, theirs first and then the most, with no wider place among them', () => {
    const places = placesToChoose(INDEX, ['SE', 'NO', 'unsaid']);
    expect(ids(places)).toEqual('SE NO US GB DE IN CA AU PL FR NZ unsaid'.split(' '));
    // One they've chosen that has none now is still there to untick.
    expect(places[1]).toEqual({ id: 'NO', name: 'Norway', jobs: 0 });
    expect(places[3]).toEqual({ id: 'GB', name: 'United Kingdom', jobs: 70 });
    expect(places.at(-1)).toEqual({ id: 'unsaid', name: 'Where they don’t say', jobs: 99 });
  });

  it('come after everywhere, where there’s a file of it, whichever they’ve chosen', () => {
    const every = index({ SE: 3, DE: 2, everywhere: 9 });
    expect(ids(placesToChoose(every, ['DE']))).toEqual(['everywhere', 'DE', 'SE', 'unsaid']);
    const [first] = placesToChoose(every, ['everywhere']);
    expect(first).toMatchObject({ id: 'everywhere', name: 'Everywhere', jobs: 9 });
    expect(ids(placesToChoose(every, ['everywhere']))).toHaveLength(4);
    for (const typed of ['every', 'all', 'All countries', 'Anywhere', 'world']) {
      expect(ids(placesFound(placesToChoose(every, []), typed))).toEqual(['everywhere']);
    }
    for (const typed of ['very', 'orld']) {
      expect(placesFound(placesToChoose(every, []), typed)).toEqual([]);
    }
  });

  it.each([
    ['un', 'US GB AE WF'],
    ['al', 'AL DZ PT WF'],
    ['an', 'AD DE IR AL'],
    ['ve', 'VE'],
    ['ira', 'IR AE'],
    ['all', 'everywhere WF'],
    ['any', 'everywhere DE'],
    ['e', 'everywhere AE US DE GB VE DZ unsaid'],
  ])('have the ones with a word that starts with what’s typed first: %s', (typed, found) => {
    const jobs = { US: 9, DE: 8, GB: 7, AE: 6, PT: 5, IR: 4, VE: 3, AL: 2, DZ: 1, AD: 1, WF: 1 };
    const places = placesToChoose(index({ ...jobs, everywhere: 50 }), []);
    expect(ids(placesFound(places, typed))).toEqual(found.split(' '));
  });

  it.each([
    ['a country', ['SE'], ['SE', 'DE'], ['SE', 'DE']],
    ['none', ['SE'], [], []],
    [
      'everywhere, which has theirs in it',
      ['SE', 'DE'],
      ['SE', 'DE', 'everywhere'],
      ['everywhere'],
    ],
    ['a country after everywhere, in its place', ['everywhere'], ['everywhere', 'SE'], ['SE']],
    ['everywhere again', ['everywhere'], ['everywhere'], ['everywhere']],
    ['nothing after everywhere', ['everywhere'], [], []],
  ])('are ticked as they press them: %s', (_, was, now, ticked) => {
    expect(tickedNow(was, now)).toEqual(ticked);
  });

  it('are found by any part of their names, whatever the case or accents', () => {
    const places = placesToChoose(index({ TR: 3, DE: 2, CI: 1 }), []);
    expect(ids(placesFound(places, ' TURK'))).toEqual(['TR']);
    expect(ids(placesFound(places, 'cote'))).toEqual(['CI']);
    expect(ids(placesFound(places, 'cote d iv'))).toEqual(['CI']);
    expect(ids(placesFound(places, ''))).toEqual(['TR', 'DE', 'CI', 'unsaid']);
    expect(placesFound(places, 'zz')).toEqual([]);
  });

  it.each([
    [['SE'], 'Sweden'],
    [['SE', 'GB'], 'Sweden and the United Kingdom'],
    [['SE', 'DE', 'unsaid', 'NO'], 'Sweden, Germany and Norway'],
    [['SE', 'DE', 'NO', 'FI'], 'Sweden, Germany and 2 more'],
    [['unsaid'], 'places they don’t name'],
    [['everywhere'], 'all countries'],
  ])('are said back in a sentence: %j', (chosen, words) => {
    expect(placesWords(chosen)).toBe(words);
  });

  it('are all named where there’s room for them', () => {
    expect(placesWords(['SE', 'DE', 'NO', 'FI'], Infinity)).toBe(
      'Sweden, Germany, Norway and Finland',
    );
  });
});
