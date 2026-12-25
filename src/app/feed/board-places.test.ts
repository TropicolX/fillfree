import { describe, expect, it } from 'vitest';
import type { BoardIndex } from '../../job-board/places';
import { placesFound, placesToChoose, placesWords } from './board-places';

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

  it('are found by any part of their names, whatever the case or accents', () => {
    const places = placesToChoose(index({ TR: 3, DE: 2, CI: 1 }), []);
    expect(ids(placesFound(places, ' TURK'))).toEqual(['TR']);
    expect(ids(placesFound(places, 'cote'))).toEqual(['CI']);
    expect(ids(placesFound(places, ''))).toEqual(['TR', 'DE', 'CI', 'unsaid']);
    expect(placesFound(places, 'zz')).toEqual([]);
  });

  it.each([
    [['SE'], 'Sweden'],
    [['SE', 'GB'], 'Sweden and the United Kingdom'],
    [['SE', 'DE', 'unsaid', 'NO'], 'Sweden, Germany and Norway'],
    [['SE', 'DE', 'NO', 'FI'], 'Sweden, Germany and 2 more'],
    [['unsaid'], 'places they don’t name'],
  ])('are said back in a sentence: %j', (chosen, words) => {
    expect(placesWords(chosen)).toBe(words);
  });

  it('are all named where there’s room for them', () => {
    expect(placesWords(['SE', 'DE', 'NO', 'FI'], Infinity)).toBe(
      'Sweden, Germany, Norway and Finland',
    );
  });
});
