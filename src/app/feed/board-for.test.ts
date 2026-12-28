import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { keepBoard } from '../../job-board/kept-shelves.fixture';
import { setLogSink } from '../../lib/logger';
import { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import {
  countriesFor,
  isBoardInUse,
  placesInUse,
  placesSeen,
  placesUntilChosen,
} from './board-for';

const livingIn = (country: string) =>
  Profile.parse({
    id: 'p',
    createdAt: 0,
    updatedAt: 0,
    name: 'Mine',
    contact: { location: { country } },
  });

describe('the countries the job board starts from', () => {
  it('are where they can work, and else where they live', () => {
    const here = livingIn('Sweden');
    expect(countriesFor(here, ['DE', 'EU'])).toEqual(['DE', 'EU']);
    expect(countriesFor(here, null)).toEqual(['SE']);
    // They named none they can work in already: where they live is still the likeliest.
    expect(countriesFor(here, [])).toEqual(['SE']);
  });

  it('are none where nothing says', () => {
    expect(countriesFor(livingIn(''), null)).toEqual([]);
    expect(countriesFor(undefined, null)).toEqual([]);
    expect(countriesFor(undefined, ['NO'])).toEqual(['NO']);
  });

  it('have each country of a region once, and are everywhere where there are none', () => {
    const all = placesUntilChosen(['NZ', 'DE', 'EU']);
    expect(all.slice(0, 3)).toEqual(['NZ', 'DE', 'AT']);
    expect([all.length, new Set(all).size]).toEqual([31, 31]);
    expect(placesUntilChosen([])).toEqual(['everywhere']);
    expect(placesUntilChosen()).toEqual(['everywhere']);
  });
});

describe('the places whose jobs they see', () => {
  let db: AppDb;
  let settings: SettingsRepository;
  beforeEach(() => {
    db = new AppDb(crypto.randomUUID());
    settings = new SettingsRepository(db);
  });
  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });
  const inSweden = () => Promise.resolve(livingIn('Sweden'));

  it('are the ones they chose, and until then where they can work', async () => {
    expect(await placesSeen(inSweden, settings)).toEqual(['SE']);
    await settings.set('boardPlaces', ['DE']);
    expect(await placesSeen(inSweden, settings)).toEqual(['DE']);
    // Turned off, it stays off.
    await settings.set('boardPlaces', []);
    expect(await placesSeen(inSweden, settings)).toEqual([]);
  });

  it('are everywhere where their profile can’t be read', async () => {
    const logged: string[] = [];
    onTestFinished(setLogSink((level, message) => logged.push(`${level}: ${message}`)));
    const unread = () => Promise.reject(new Error('Closed.'));
    expect(await placesSeen(unread, settings)).toEqual(['everywhere']);
    expect(logged).toEqual(['warn: Jobs: the countries they can work in couldn’t be read']);
  });

  it('are none before the board is first asked for, unless they’ve chosen some', async () => {
    const now = async () => [
      await isBoardInUse(db, settings),
      await placesInUse(db, inSweden, settings),
    ];
    expect(await now()).toEqual([false, []]);
    await settings.set('boardPlaces', ['DE']);
    expect(await now()).toEqual([true, ['DE']]);
    await settings.set('boardPlaces', []);
    expect(await now()).toEqual([false, []]);

    await keepBoard(db, {}, { at: 7 });
    // What's here still has to go.
    expect(await now()).toEqual([true, []]);
    await settings.set('boardPlaces', null);
    expect(await now()).toEqual([true, ['SE']]);
  });
});
