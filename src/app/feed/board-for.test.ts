import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { keepBoard } from '../../job-board/kept-shelves.fixture';
import { setLogSink } from '../../lib/logger';
import { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { countriesFor, isBoardInUse, placesInUse, placesSeen, theirCountries } from './board-for';

const livingIn = (country: string) =>
  Profile.parse({
    id: 'p',
    createdAt: 0,
    updatedAt: 0,
    name: 'Mine',
    contact: { location: { country } },
  });

describe('the countries whose jobs come first', () => {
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
});

describe('the job board’s settings', () => {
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

  it('say the countries they can work in, and nothing where those can’t be read', async () => {
    const inSweden = () => Promise.resolve(livingIn('Sweden'));
    expect(await theirCountries(inSweden, settings)).toEqual(['SE']);
    await settings.set('workIn', ['DE']);
    expect(await theirCountries(inSweden, settings)).toEqual(['DE']);

    const logged: string[] = [];
    onTestFinished(setLogSink((level, message) => logged.push(`${level}: ${message}`)));
    const unread = () => Promise.reject(new Error('Closed.'));
    expect(await theirCountries(unread, settings)).toBeUndefined();
    expect(logged).toEqual(['warn: Jobs: the countries they can work in couldn’t be read']);
  });

  it('show the jobs they chose, and every one until then, wherever they can work', async () => {
    await settings.set('workIn', ['SE']);
    expect(await placesSeen(settings)).toEqual(['everywhere']);
    await settings.set('boardPlaces', ['DE']);
    expect(await placesSeen(settings)).toEqual(['DE']);
    // Turned off, it stays off.
    await settings.set('boardPlaces', []);
    expect(await placesSeen(settings)).toEqual([]);
  });

  it('show none before the board is first asked for, unless they’ve chosen some', async () => {
    const now = async () => [await isBoardInUse(db, settings), await placesInUse(db, settings)];
    expect(await now()).toEqual([false, []]);
    await settings.set('boardPlaces', ['DE']);
    expect(await now()).toEqual([true, ['DE']]);
    await settings.set('boardPlaces', []);
    expect(await now()).toEqual([false, []]);

    await keepBoard(db, {}, { at: 7 });
    // What's here still has to go.
    expect(await now()).toEqual([true, []]);
    await settings.set('boardPlaces', null);
    expect(await now()).toEqual([true, ['everywhere']]);
  });
});
