import { describe, expect, it } from 'vitest';
import { REGIONS } from '../../bank/standing';
import type { JobsByPlace } from '../../job-board/places';
import {
  boxesTicked,
  chosenNow,
  gettingWords,
  placesFound,
  placesToChoose,
  placesWords,
  theirOwn,
} from './board-places';

/** So many jobs in each of these places, and everywhere. */
const countsOf = ({ everywhere = 0, ...places }: Record<string, number>): JobsByPlace => ({
  jobs: everywhere,
  places,
});
const COUNTS = countsOf({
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
    const places = placesToChoose(COUNTS, ['SE', 'NO', 'unsaid']);
    expect(ids(places)).toEqual('everywhere SE NO US GB DE IN CA AU PL FR NZ unsaid'.split(' '));
    // One they've chosen that has none now is still there to untick.
    expect(places[2]).toEqual({ id: 'NO', name: 'Norway', jobs: 0 });
    expect(places[4]).toEqual({ id: 'GB', name: 'United Kingdom', jobs: 70 });
    expect(places.at(-1)).toEqual({ id: 'unsaid', name: 'Where they don’t say', jobs: 99 });
  });

  it('come after everywhere, whichever they’ve chosen', () => {
    const every = countsOf({ SE: 3, DE: 2, everywhere: 9 });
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
    const places = placesToChoose(countsOf({ ...jobs, everywhere: 50 }), []);
    expect(ids(placesFound(places, typed))).toEqual(found.split(' '));
  });

  describe('ticked and unticked', () => {
    const FOUR = countsOf({ SE: 3, DE: 2, FR: 1, EU: 5, everywhere: 9 });
    /** What's chosen after pressing each box in turn, as the list ticks and unticks them. */
    const press = (chosen: readonly string[], ...boxes: string[]) =>
      boxes.reduce<readonly string[]>((now, box) => {
        const ticked = boxesTicked(now);
        const next = ticked.includes(box) ? ticked.filter((id) => id !== box) : [...ticked, box];
        return chosenNow(FOUR, now, next);
      }, chosen);

    it('are the ones pressed, in turn', () => {
      expect(press(['SE'], 'DE')).toEqual(['SE', 'DE']);
      expect(press(['SE'], 'DE', 'SE')).toEqual(['DE']);
      expect(press(['SE'], 'SE')).toEqual([]);
      expect(boxesTicked(['SE'])).toEqual(['SE']);
    });

    it('are all of them with everywhere, and none once it’s unticked', () => {
      expect(press(['SE'], 'everywhere')).toEqual(['everywhere']);
      const all = boxesTicked(['everywhere']);
      expect(all).toEqual(expect.arrayContaining(['everywhere', 'SE', 'DE', 'FR', 'unsaid']));
      expect(press(['everywhere'], 'everywhere')).toEqual([]);
    });

    it('are every other with one unticked, and everywhere again with it back', () => {
      expect(press(['everywhere'], 'DE')).toEqual(['everywhere', 'but:DE']);
      const rest = boxesTicked(['everywhere', 'but:DE']);
      expect(rest).toEqual(expect.arrayContaining(['SE', 'FR', 'unsaid']));
      expect(rest).not.toContain('DE');
      expect(rest).not.toContain('everywhere');
      expect(press(['everywhere'], 'DE', 'unsaid')).toEqual(['everywhere', 'but:DE', 'but:unsaid']);
      expect(press(['everywhere'], 'DE', 'FR', 'DE')).toEqual(['everywhere', 'but:FR']);
      expect(press(['everywhere'], 'DE', 'DE')).toEqual(['everywhere']);
      expect(press(['everywhere'], 'DE', 'FR', 'everywhere')).toEqual(['everywhere']);
    });

    it('are none, or everywhere, with the last of them pressed', () => {
      expect(press(['everywhere'], 'SE', 'DE', 'FR', 'unsaid')).toEqual([]);
      expect(press([], 'SE', 'DE', 'FR')).toEqual(['SE', 'DE', 'FR']);
      expect(press([], 'SE', 'DE', 'FR', 'unsaid')).toEqual(['everywhere']);
    });

    it('take in a country with no jobs yet, which can be left out like any other', () => {
      expect(boxesTicked(['everywhere'])).toContain('NZ');
      expect(boxesTicked(['everywhere', 'but:DE'])).toContain('NZ');
      expect(press(['NZ'], 'everywhere', 'NZ')).toEqual(['everywhere', 'but:NZ']);
      expect(press(['everywhere', 'but:NZ'], 'NZ')).toEqual(['everywhere']);
    });

    it('stay left out while the board has no jobs there', () => {
      expect(press(['everywhere', 'but:NO'], 'DE')).toEqual(['everywhere', 'but:NO', 'but:DE']);
      expect(theirOwn(['everywhere', 'but:NO'])).toEqual(['NO']);
      expect(theirOwn(['SE', 'DE'])).toEqual(['SE', 'DE']);
    });
  });

  it('are found by any part of their names, whatever the case or accents', () => {
    const places = placesToChoose(countsOf({ TR: 3, DE: 2, CI: 1 }), []);
    expect(ids(placesFound(places, ' TURK'))).toEqual(['TR']);
    expect(ids(placesFound(places, 'cote'))).toEqual(['CI']);
    expect(ids(placesFound(places, 'cote d iv'))).toEqual(['CI']);
    expect(ids(placesFound(places, ''))).toEqual(['everywhere', 'TR', 'DE', 'CI', 'unsaid']);
    expect(placesFound(places, 'zz')).toEqual([]);
  });

  it.each([
    [['SE'], 'Sweden'],
    [['SE', 'GB'], 'Sweden and the United Kingdom'],
    [['SE', 'DE', 'unsaid', 'NO'], 'Sweden, Germany and Norway'],
    [['SE', 'DE', 'NO', 'FI'], 'Sweden, Germany and 2 more'],
    [['unsaid'], 'places they don’t name'],
    [['everywhere'], 'all countries'],
    [['everywhere', 'but:DE'], 'all countries but Germany'],
    [
      ['everywhere', 'but:DE', 'but:unsaid', 'but:GB'],
      'all countries but Germany and the United Kingdom',
    ],
    [
      ['everywhere', 'but:DE', 'but:SE', 'but:NO', 'but:FI'],
      'all countries but Germany, Sweden and 2 more',
    ],
    [['everywhere', 'but:unsaid'], 'all countries'],
  ])('are said back in a sentence: %j', (chosen, words) => {
    expect(placesWords(chosen)).toBe(words);
  });

  it('are the EU and EEA by one name, with every country of it', () => {
    const eu = REGIONS['EU']?.members ?? [];
    expect(placesWords(eu)).toBe('the EU and EEA');
    expect(placesWords(['GB', ...eu, 'KE'])).toBe('the EU and EEA, the United Kingdom and Kenya');
    expect(placesWords(['everywhere', ...eu.map((id) => `but:${id}`)])).toBe(
      'all countries but the EU and EEA',
    );
    expect(placesWords(eu.slice(1))).toBe('Belgium, Bulgaria and 27 more');
  });

  it.each([
    [['everywhere'], 'Getting the 2,070 jobs in all countries…'],
    [['SE'], 'Getting the 10 jobs in Sweden…'],
    [['NO'], 'Getting the 1 job in Norway…'],
    [['unsaid'], 'Getting the 99 jobs in places they don’t name…'],
    // One whose count isn't known, or is of none, and more than one, as a job can be in both.
    [['IS'], 'Getting the jobs in Iceland…'],
    [['FI'], 'Getting the jobs in Finland…'],
    [['SE', 'DE'], 'Getting the jobs in Sweden and Germany…'],
    [['everywhere', 'but:DE'], 'Getting the jobs in all countries but Germany…'],
  ])('say how many are on their way, where that’s known: %j', (coming, words) => {
    const counts = countsOf({ everywhere: 2070, ...COUNTS.places, NO: 1, FI: 0 });
    expect(gettingWords(coming, counts)).toBe(words);
    expect(gettingWords(coming, undefined)).toBe(`Getting the jobs in ${placesWords(coming)}…`);
  });

  it('are all named where there’s room for them', () => {
    expect(placesWords(['SE', 'DE', 'NO', 'FI'], Infinity)).toBe(
      'Sweden, Germany, Norway and Finland',
    );
    expect(placesWords(['everywhere'], Infinity, 'everywhere')).toBe('everywhere');
  });
});
