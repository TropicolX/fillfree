import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { employersInFeed } from './employers-in-feed';
import { STARTER_EMPLOYERS } from './starter';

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

const KELPLINE = { board: 'ashby' as const, name: 'kelpline', company: 'Kelpline' };

it('are none until they add one, as the job board has the jobs of those fillfree starts with', async () => {
  expect(await employersInFeed(settings)).toEqual([]);
  await settings.set('boardPlaces', ['SE']);
  expect(await employersInFeed(settings)).toEqual([]);
});

it('are those fillfree starts with where the job board is off', async () => {
  await settings.set('boardPlaces', []);
  expect(await employersInFeed(settings)).toEqual(STARTER_EMPLOYERS);
});

it('are the ones they chose, none included, with the job board on or off', async () => {
  for (const places of [null, ['SE'], []]) {
    await settings.set('boardPlaces', places);
    for (const chosen of [[KELPLINE], []]) {
      await settings.set('feedEmployers', chosen);
      expect(await employersInFeed(settings)).toEqual(chosen);
    }
  }
});
