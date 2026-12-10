import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProfilesRepository } from '../../profiles/profiles-repository';
import type { ResumeSummary } from '../../resume/summary';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { fixProfile, readInUse, removeFromProfile, restoreToProfile } from './changes';

/* The profile in use, read and changed where it's kept, as setup and the Profiles page do. */

let db: AppDb;
let stores: { settings: SettingsRepository; profiles: ProfilesRepository };

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  stores = { settings: new SettingsRepository(db), profiles: new ProfilesRepository(db) };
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
