import { describe, expect, it } from 'vitest';
import type { BoardIndex } from '../../job-board/places';
import {
  boxesTicked,
  chosenNow,
  firstPlaces,
  placesFound,
  placesToAdd,
  placesToChoose,
  placesWords,
  theirOwn,
  withAdded,
  withPicked,
} from './board-places';
import { countriesAsked } from '../../jobs/search';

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

  it('are offered first as the ones they can work in, ticked, then the biggest', () => {
    const first = firstPlaces(INDEX, ['SE']);
    expect(first.ticked).toEqual(['SE']);
    expect(ids(first.offered)).toEqual('SE US GB DE IN CA'.split(' '));
    expect(ids(firstPlaces(INDEX, []).offered)).toEqual('US GB DE IN CA AU'.split(' '));
    expect(firstPlaces(INDEX, []).ticked).toEqual([]);
  });

  it('are offered from the EU before the others, unticked, where they can work in all of it', () => {
    const first = firstPlaces(INDEX, ['NZ', 'EU']);
    expect(first.ticked).toEqual(['NZ']);
    expect(ids(first.offered)).toEqual('NZ DE PL FR SE US'.split(' '));
  });

  it('are every one of theirs, however many, with everywhere after them', () => {
    const theirs = 'SE NO DK FI DE FR NL BE IT ES'.split(' ');
    const first = firstPlaces(index({ SE: 3, US: 9, everywhere: 12 }), theirs);
    expect(first.ticked).toEqual(theirs);
    expect(ids(first.offered)).toEqual([...theirs, 'everywhere']);
  });

  it('have the ones picked from every one in place of the last not picked', () => {
    const { offered } = firstPlaces(INDEX, ['SE']);
    const picked = (...places: string[]) => ids(withPicked(INDEX, offered, places));
    expect(picked('SE', 'NZ', 'CA')).toEqual('SE US GB DE CA NZ'.split(' '));
    // Unpicked there, one offered stays offered.
    expect(picked('US')).toEqual(ids(offered));
    const many = 'NZ FR PL NO DK FI IT ES'.split(' ');
    expect(picked('SE', ...many)).toEqual(['SE', ...many]);
    // Everywhere is always offered, last.
    const every = index({ SE: 3, US: 9, DE: 2, everywhere: 12 });
    const first = firstPlaces(every, ['SE']).offered;
    expect(ids(first)).toEqual('SE US DE everywhere'.split(' '));
    expect(ids(withPicked(every, first, ['FR', 'NO', 'IT']))).toEqual(
      'FR NO IT everywhere'.split(' '),
    );
    expect(ids(withPicked(every, first, ['everywhere']))).toEqual(ids(first));
    // One left out of it is there to tick again.
    expect(ids(withPicked(every, first, ['everywhere', 'but:FR']))).toEqual(
      'SE US FR everywhere'.split(' '),
    );
  });

  describe('ticked and unticked', () => {
    const FOUR = index({ SE: 3, DE: 2, FR: 1, EU: 5, everywhere: 9 });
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
      // With no file of everywhere, there's only each of them.
      const three = index({ SE: 3, DE: 2 });
      expect(chosenNow(three, ['SE', 'DE'], ['SE', 'DE', 'unsaid'])).toEqual([
        'SE',
        'DE',
        'unsaid',
      ]);
    });

    it('take in a country with no jobs yet, which can be left out like any other', () => {
      // One they can work in is offered whether or not the board has jobs there.
      expect(ids(firstPlaces(FOUR, ['NZ']).offered)).toContain('NZ');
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

  it('are all named where there’s room for them', () => {
    expect(placesWords(['SE', 'DE', 'NO', 'FI'], Infinity)).toBe(
      'Sweden, Germany, Norway and Finland',
    );
    expect(placesWords(['everywhere'], Infinity, 'everywhere')).toBe('everywhere');
  });
});

describe('a country a search names that isn’t one of theirs', () => {
  const add = (where: string, chosen: readonly string[], of = INDEX) =>
    placesToAdd(countriesAsked({ where }), chosen, of);

  it('is offered, with how many jobs it has', () => {
    expect(add('berlin germany', ['SE'])).toEqual({
      ids: ['DE'],
      title: 'Germany isn’t among the countries you chose.',
      has: 'It has 60 software jobs.',
      add: 'Add Germany',
    });
    expect(add('uk', ['SE'], index({ GB: 2_619 }))).toMatchObject({
      title: 'The United Kingdom isn’t among the countries you chose.',
      has: 'It has 2,619 software jobs.',
      add: 'Add the United Kingdom',
    });
    expect(add('Sweden', ['DE'], index({ SE: 1 }))?.has).toBe('It has 1 software job.');
    // By a part of it, which has no jobs of its own to count.
    expect(add('Scotland', ['SE'])?.add).toBe('Add the United Kingdom');
  });

  it('is offered with the others that aren’t, each once, and none that is', () => {
    expect(add('Sweden, Germany, France or Germany', ['SE'])).toEqual({
      ids: ['DE', 'FR'],
      title: 'Germany and France aren’t among the countries you chose.',
      has: 'Each has software jobs.',
      add: 'Add them',
    });
    expect(add('Sweden or Germany', ['SE'])?.ids).toEqual(['DE']);
  });

  it('is offered where it was left out of everywhere, and goes back in it', () => {
    const chosen = ['everywhere', 'but:DE', 'but:FR'];
    expect(add('Sweden or Germany', chosen)).toMatchObject({ ids: ['DE'], add: 'Add Germany' });
    expect(withAdded(chosen, ['DE'])).toEqual(['everywhere', 'but:FR']);
    expect(withAdded(chosen, ['DE', 'FR'])).toEqual(['everywhere']);
    expect(withAdded(['SE'], ['DE'])).toEqual(['SE', 'DE']);
  });

  it('is each one of a part of the world, those with the most jobs by name', () => {
    expect(add('Europe', ['PL'])).toEqual({
      ids: ['GB', 'DE', 'FR', 'SE'],
      title: 'The United Kingdom, Germany and 2 more aren’t among the countries you chose.',
      has: 'Each has software jobs.',
      add: 'Add them',
    });
    // As they were typed, where each is named.
    expect(add('Sweden, Poland, Germany', ['GB'])?.ids).toEqual(['SE', 'PL', 'DE']);
    expect(add('Nordics', ['GB'])?.add).toBe('Add Sweden');
    expect(add('Canada or Oceania', ['AU'])?.ids).toEqual(['CA', 'NZ']);
    expect(add('Asia', ['IN'])).toBeUndefined();
    // Its jobs come whichever country is theirs.
    expect(add('Worldwide', ['IN'])).toBeUndefined();
  });

  it('is offered for the one a remote job is to be done from too', () => {
    const from = countriesAsked({ where: 'Kiel', work: 'remote', from: 'DE' });
    expect(placesToAdd(from, ['SE'], INDEX)?.ids).toEqual(['DE']);
    expect(placesToAdd(from, ['SE', 'DE'], INDEX)).toBeUndefined();
    const both = countriesAsked({ where: 'Germany', work: 'remote', from: 'DE' });
    expect(placesToAdd(both, ['SE'], INDEX)?.ids).toEqual(['DE']);
  });

  it('isn’t offered where it’s theirs, has no jobs, or is no country', () => {
    expect(add('Germany', ['SE', 'DE'])).toBeUndefined();
    expect(add('Germany', ['everywhere'])).toBeUndefined();
    expect(add('Sweden', ['everywhere', 'but:DE'])).toBeUndefined();
    expect(add('Norway', ['SE'])).toBeUndefined();
    expect(add('Ystad', ['SE'])).toBeUndefined();
    // They've turned the job board off, or not said yet: the card asks that.
    expect(add('Germany', [])).toBeUndefined();
  });
});
