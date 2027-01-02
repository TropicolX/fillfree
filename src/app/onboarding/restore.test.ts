import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { everyShelf } from '../../bank/every-shelf.fixture';
import { BankRepository } from '../../bank/repository';
import { ProfilesRepository } from '../../profiles/profiles-repository';
import { CURRENT_SCHEMA_VERSION, exportData } from '../../storage/backup';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { ChangesRepository } from '../../writing/changes-repository';
import { restoreBackup, type Restoring } from './restore';

const backup = (contents: object) =>
  new File([JSON.stringify(contents)], 'fillfree-backup.json', { type: 'application/json' });

const valid = (schemaVersion = CURRENT_SCHEMA_VERSION) => ({
  format: 'fillfree-export',
  version: 1,
  schemaVersion,
  exportedAt: '2026-11-28T10:00:00.000Z',
  tables: { settings: [{ key: 'theme', value: 'dark' }] },
});

describe('restoring a backup from the welcome', () => {
  let db: AppDb;
  beforeEach(() => {
    db = new AppDb(crypto.randomUUID());
  });
  afterEach(async () => {
    db.close();
    await Dexie.delete(db.name);
  });

  it('restores what the backup holds', async () => {
    const none = { applications: 0, answers: 0, stories: 0, documents: 0, jobs: 0 };
    expect(await restoreBackup(db, backup(valid()))).toEqual(none);
    expect(await new SettingsRepository(db).get('theme')).toBe('dark');
  });

  it('says how much of each came back, the answers of both kinds together', async () => {
    const before = new AppDb(crypto.randomUUID());
    const [answer, ...others] = everyShelf('profile-1', 'application-1');
    const bank = new BankRepository(before);
    for (const entry of [answer, ...others, ...others]) if (entry) await bank.create(entry);
    const file = backup(await exportData(before));
    before.close();
    await Dexie.delete(before.name);
    // An answer and two whys, and two stories: how they work and what they're like aren't either.
    expect(await restoreBackup(db, file)).toEqual({
      ...{ applications: 0, answers: 3, stories: 2, documents: 0, jobs: 0 },
    });
  });

  it('tells each part by its name as it’s put back, with their own profile once it’s come', async () => {
    const before = new AppDb(crypto.randomUUID());
    const profiles = new ProfilesRepository(before);
    const contact = { fullName: 'Ada Pike', email: 'ada@example.com' };
    await profiles.create({ name: 'Mine', contact });
    const inUse = await profiles.create({ name: 'Tides', contact });
    const settings = new SettingsRepository(before);
    await settings.set('answersAskLater', []);
    await settings.set('profileInUse', inUse.id);
    const [story] = everyShelf(inUse.id, 'application-1');
    if (story) await new BankRepository(before).create(story);
    await new ChangesRepository(before).create({
      ...{ profileId: inUse.id, entryId: null, question: 'Why here?', kind: 'why', theme: null },
      ...{ drafted: 'I like the tides.', filled: 'I like the tides here.' },
    });
    const file = backup(await exportData(before));
    before.close();
    await Dexie.delete(before.name);

    const told: Restoring[] = [];
    await restoreBackup(db, file, (now) => told.push(now));

    // The small ones go under the name of the part before them, and the settings, first, under none.
    expect(told.map(({ part }) => part)).toEqual([
      'Your 2 profiles',
      '1 answer and story',
      '1 answer and story',
    ]);
    expect(told.map(({ profile }) => profile?.name)).toEqual(['Tides', 'Tides', 'Tides']);
    expect(told.map(({ done }) => done)).toEqual([2 / 6, 4 / 6, 5 / 6]);
  });

  it("says why a file can't be restored, and changes nothing", async () => {
    await new SettingsRepository(db).set('theme', 'light');

    await expect(restoreBackup(db, new File(['not json'], 'notes.txt'))).rejects.toThrow(
      'That file isn’t a fillfree backup. Nothing on this device has changed.',
    );
    await expect(restoreBackup(db, backup({ format: 'something else' }))).rejects.toThrow(
      'That file isn’t a fillfree backup. Nothing on this device has changed.',
    );
    await expect(
      restoreBackup(db, backup(valid(CURRENT_SCHEMA_VERSION + 1))),
    ).rejects.toMatchObject({
      message:
        'It comes from a newer fillfree than this one. Update fillfree, then try it again. Nothing on this device has changed.',
      isNewer: true,
    });
    expect(await new SettingsRepository(db).get('theme')).toBe('light');
  });

  it('gives a backup it couldn’t read its code, and none to the rest', async () => {
    await expect(
      restoreBackup(db, backup({ ...valid(), tables: { leftovers: [{ id: 1 }] } })),
    ).rejects.toMatchObject({
      message: 'It may be damaged. Nothing on this device has changed.',
      code: 'E401',
    });
    await expect(restoreBackup(db, new File(['not json'], 'notes.txt'))).rejects.toMatchObject({
      code: undefined,
    });
  });
});
