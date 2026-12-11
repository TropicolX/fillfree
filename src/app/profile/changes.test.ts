import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { BankRepository } from '../../bank/repository';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProfilesRepository } from '../../profiles/profiles-repository';
import type { ResumeSummary } from '../../resume/summary';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import {
  deleteProfile,
  fixProfile,
  lookingFor,
  makeProfile,
  profileNames,
  putInUse,
  readInUse,
  readProfile,
  removeFromProfile,
  renameProfile,
  restoreToProfile,
  undeleteProfile,
} from './changes';

/* The profile in use, read and changed where it's kept, as setup and the Profiles page do. */

let db: AppDb;
let stores: { settings: SettingsRepository; profiles: ProfilesRepository };

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  // A clock that moves on at every write, as a person's clicks do: two profiles made in one
  // millisecond would tie on when each was made, and the order they're listed in with them.
  let at = Date.now();
  const profiles = new ProfilesRepository(db, { now: () => (at += 1) });
  stores = { settings: new SettingsRepository(db), profiles };
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

/** A made-up person's profile, read from a resume with two doubts, and kept as the one in use. */
async function readFromResume() {
  const profile = await stores.profiles.create({
    name: 'Linnea Haverkamp',
    contact: { fullName: 'Linnea Haverkamp', phone: '+44 20 7946 000' },
    experience: [
      { id: 'experience-1', company: 'Harbour Ferries', title: 'Deck officer', start: '2021' },
      { id: 'experience-2', company: 'Northwind', title: 'Deckhand', start: '2018', end: '2021' },
    ],
  });
  const summary: ResumeSummary = {
    fileName: 'linnea-haverkamp.pdf',
    size: 8,
    readAt: 1,
    profileId: profile.id,
    counts: { roles: 2, degrees: 0, skills: 0 },
    unsure: [
      { field: 'contact.phone', reason: 'It looked cut off' },
      { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
    ],
  };
  await stores.settings.set('resumeImport', summary);
  await stores.settings.set('profileInUse', profile.id);
  return profile;
}

describe('the profile in use', () => {
  it('is none where no resume was read, or the profile it filled is gone', async () => {
    expect(await readInUse(stores)).toBeNull();
    const profile = await readFromResume();
    await stores.profiles.delete(profile.id);
    expect(await readInUse(stores)).toBeNull();
  });

  it('is the profile the resume was read into, with the doubts still open', async () => {
    const profile = await readFromResume();
    const inUse = await readInUse(stores);
    expect(inUse?.profile.id).toBe(profile.id);
    expect(inUse?.unsure.map(({ field }) => field)).toEqual([
      'contact.phone',
      'experience.experience-1.dates',
    ]);
  });

  it('is the one chosen, with no doubts where the resume was read into another', async () => {
    await readFromResume();
    const other = await stores.profiles.create({ name: 'Harbour work' });
    await stores.settings.set('profileInUse', other.id);
    expect(await readInUse(stores)).toEqual({ profile: other, unsure: [] });
  });
});

describe('more than one profile', () => {
  it('lists them in the order they were made, whichever changed last', async () => {
    const first = await readFromResume();
    // A moment apart, so each has its own time.
    await new Promise((done) => setTimeout(done, 2));
    const second = await stores.profiles.create({ name: 'Pilotage roles' });
    expect((await stores.profiles.list()).map(({ id }) => id)).toEqual([second.id, first.id]);
    expect(await profileNames(stores)).toEqual([
      { id: first.id, name: 'Linnea Haverkamp' },
      { id: second.id, name: 'Pilotage roles' },
    ]);
  });

  it('reads any of them, with setup’s doubts only on the one the resume was read into', async () => {
    const read = await readFromResume();
    const other = await stores.profiles.create({ name: 'Pilotage roles' });
    expect((await readProfile(stores, read.id))?.unsure).toHaveLength(2);
    expect(await readProfile(stores, other.id)).toEqual({ profile: other, unsure: [] });
    expect(await readProfile(stores, 'a-profile-since-deleted')).toBeNull();
  });

  it('makes one the one forms get', async () => {
    await readFromResume();
    const other = await stores.profiles.create({ name: 'Pilotage roles' });
    await putInUse(stores, other.id);
    expect((await readInUse(stores))?.profile.id).toBe(other.id);
  });

  it('renames one, and leaves the rest of it and the other as they were', async () => {
    const read = await readFromResume();
    const other = await stores.profiles.create({ name: 'Pilotage roles' });
    const renamed = await renameProfile(stores, other.id, 'Harbour pilot roles');
    expect(renamed).toMatchObject({ id: other.id, name: 'Harbour pilot roles' });
    expect(await profileNames(stores)).toEqual([
      { id: read.id, name: 'Linnea Haverkamp' },
      { id: other.id, name: 'Harbour pilot roles' },
    ]);
    expect((await stores.profiles.get(read.id))?.contact).toEqual(read.contact);
  });

  it('deletes the one in use, handing forms the other, and puts both back as they were', async () => {
    const read = await readFromResume();
    const other = await stores.profiles.create({ name: 'Pilotage roles' });
    const taken = await deleteProfile(stores, read.id);
    expect(taken?.inUseNow?.id).toBe(other.id);
    expect(await profileNames(stores)).toEqual([{ id: other.id, name: 'Pilotage roles' }]);
    expect((await readInUse(stores))?.profile.id).toBe(other.id);

    if (taken === undefined) throw new Error('Nothing was deleted');
    await undeleteProfile(stores, taken);
    expect((await readInUse(stores))?.profile).toEqual(read);
    expect(await readInUse(stores)).toMatchObject({ unsure: { length: 2 } });
  });

  it('offers a new one what she wants next under the one shown alone, and makes it', async () => {
    const bank = new BankRepository(db);
    const read = await readFromResume();
    const other = await stores.profiles.create({ name: 'Pilotage roles' });
    expect(await lookingFor({ bank }, read.id)).toBeUndefined();
    // Said where every profile has it: a new one has it already, so there's nothing to offer.
    const everyone = { words: 'Steady harbour work.', taps: [], source: 'typed' as const };
    await bank.saveNextRole({ profileId: null, ...everyone });
    expect(await lookingFor({ bank }, read.id)).toBeUndefined();

    const said = {
      words: 'A pilotage post on a busy estuary.',
      taps: ['Pilotage'],
      source: 'edited-draft' as const,
    };
    await bank.saveNextRole({ profileId: read.id, ...said });
    expect(await lookingFor({ bank }, read.id)).toEqual(said);
    expect(await lookingFor({ bank }, other.id)).toBeUndefined();

    const made = await makeProfile(stores, {
      name: 'Harbour operations',
      copyOf: read.id,
      nextRole: said,
    });
    expect(made).toMatchObject({ name: 'Harbour operations', contact: read.contact });
    expect(await lookingFor({ bank }, made.id)).toEqual(said);
    // Forms get the one they did.
    expect((await readInUse(stores))?.profile.id).toBe(read.id);
  });
});

describe('a change to the profile in use', () => {
  it('keeps a change and drops the doubt in what was changed, and only that one', async () => {
    const { id } = await readFromResume();
    const { profile, summary } = await fixProfile(stores, id, 'contact.phone', {
      phone: '+44 20 7946 0000',
    });
    expect(profile.contact.phone).toBe('+44 20 7946 0000');
    expect(summary?.unsure.map(({ field }) => field)).toEqual(['experience.experience-1.dates']);
    expect((await stores.profiles.get(id))?.contact.phone).toBe('+44 20 7946 0000');
  });

  it('leaves the doubts alone where the resume was read into another profile', async () => {
    await readFromResume();
    const other = await stores.profiles.create({ name: 'Harbour work' });
    const { summary } = await fixProfile(stores, other.id, 'contact.phone', {
      phone: '+44 20 7946 0000',
    });
    expect(summary?.unsure.map(({ field }) => field)).toEqual([
      'contact.phone',
      'experience.experience-1.dates',
    ]);
  });

  it('takes an entry out, and puts it back where it was', async () => {
    const { id } = await readFromResume();
    const taken = await removeFromProfile(stores, id, 'experience.experience-1');
    expect(taken?.profile.experience.map(({ company }) => company)).toEqual(['Northwind']);
    expect(await removeFromProfile(stores, id, 'experience.experience-1')).toBeUndefined();
    if (taken === undefined) return;
    const back = await restoreToProfile(stores, id, taken.removed);
    expect(back.experience.map(({ company }) => company)).toEqual(['Harbour Ferries', 'Northwind']);
  });
});
