import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { BankRepository } from '../bank/repository';
import { FilesRepository } from '../files/files-repository';
import { type KeptAsLeft, LIST_AS_LEFT } from '../job-board/list-as-left';
import { KeptLetters } from '../letters/kept-letters';
import { AppDb } from '../storage/db';
import { RecordNotFoundError } from '../storage/entity-repository';
import { SettingsRepository } from '../storage/settings';
import { ChangesRepository } from '../writing/changes-repository';
import { ProfilesRepository } from './profiles-repository';

let db: AppDb;
let clock: number;
let profiles: ProfilesRepository;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  clock = 1_764_000_000_000;
  let next = 0;
  profiles = new ProfilesRepository(db, { now: () => clock, newId: () => `p${++next}` });
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

describe('ProfilesRepository', () => {
  it('creates an empty profile from just a name, with every list and field defaulted', async () => {
    const profile = await profiles.create({ name: 'Product designer' });
    expect(profile).toMatchObject({
      id: 'p1',
      createdAt: clock,
      updatedAt: clock,
      name: 'Product designer',
      contact: {
        fullName: '',
        email: '',
        phone: '',
        location: { city: '', region: '', country: '', postalCode: '' },
      },
      headline: '',
      experience: [],
      skills: [],
    });
    expect(await profiles.get('p1')).toEqual(profile);
  });

  it('rejects a profile without a name and stores nothing', async () => {
    await expect(profiles.create({ name: '   ' })).rejects.toBeInstanceOf(ZodError);
    expect(await db.profiles.count()).toBe(0);
  });

  it('rejects dates that are not a year or a year and month', async () => {
    const job = { id: 'e1', company: 'Fernway', title: 'Designer', end: null };
    for (const start of ['2021-13', 'April 2021', '21-04']) {
      await expect(
        profiles.create({ name: 'Designer', experience: [{ ...job, start }] }),
      ).rejects.toBeInstanceOf(ZodError);
    }
    const ok = await profiles.create({
      name: 'Designer',
      experience: [{ ...job, start: '2021-04' }],
    });
    expect(ok.experience[0]?.start).toBe('2021-04');
  });

  it('updates fields, keeps createdAt and moves updatedAt forward', async () => {
    const created = await profiles.create({ name: 'Designer' });
    clock += 5_000;
    const updated = await profiles.update(created.id, { headline: 'Product designer, 8 years' });
    expect(updated).toMatchObject({
      headline: 'Product designer, 8 years',
      createdAt: created.createdAt,
      updatedAt: clock,
    });
  });

  it('keeps both of two quick edits that start from the same record', async () => {
    const { id } = await profiles.create({ name: 'Designer' });
    const addSkill = (name: string) =>
      profiles.update(id, (current) => ({
        ...current,
        skills: [...current.skills, { id: name, name, category: '' }],
      }));
    await Promise.all([addSkill('Figma'), addSkill('User research')]);
    expect((await profiles.get(id))?.skills.map((skill) => skill.name).sort()).toEqual([
      'Figma',
      'User research',
    ]);
  });

  it('says plainly when the profile to update is gone', async () => {
    await expect(profiles.update('missing', { headline: 'x' })).rejects.toBeInstanceOf(
      RecordNotFoundError,
    );
  });

  it('lists the most recently changed first', async () => {
    await profiles.create({ name: 'First' });
    clock += 1;
    await profiles.create({ name: 'Second' });
    clock += 1;
    await profiles.update('p1', { headline: 'edited last' });
    expect((await profiles.list()).map((profile) => profile.name)).toEqual(['First', 'Second']);
  });

  it('counts the profiles kept', async () => {
    expect(await profiles.count()).toBe(0);
    await profiles.create({ name: 'First' });
    await profiles.create({ name: 'Second' });
    expect(await profiles.count()).toBe(2);
  });

  it('duplicates a profile under a new id and a copy name', async () => {
    const original = await profiles.create({
      name: 'Designer',
      skills: [{ id: 's1', name: 'Figma' }],
    });
    clock += 1;
    const copy = await profiles.duplicate(original.id);
    expect(copy).toMatchObject({ id: 'p2', name: 'Designer (copy)', skills: original.skills });
    expect(copy.createdAt).toBe(clock);
    const long = await profiles.duplicate(original.id, 'x'.repeat(80));
    expect(long.name).toHaveLength(80);
    expect((await profiles.duplicate(long.id)).name).toMatch(/\(copy\)$/);
  });

  it('deletes a profile', async () => {
    const { id } = await profiles.create({ name: 'Designer' });
    await profiles.delete(id);
    expect(await profiles.get(id)).toBeUndefined();
  });
});

describe('taking a profile out, and putting it back', () => {
  /** A profile with what's kept to it alone, beside an answer offered under every profile. */
  async function kept(name: string) {
    const profile = await profiles.create({ name });
    const bank = new BankRepository(db);
    const own = await bank.create({
      shelf: 'answers',
      profileId: profile.id,
      question: 'Why this kind of role?',
      words: `Because of ${name}.`,
      category: 'general',
    });
    const file = await new FilesRepository(db).keepResume(
      profile.id,
      new File([new Uint8Array([37, 80, 68, 70])], `${name}.pdf`, { type: 'application/pdf' }),
    );
    const change = await new ChangesRepository(db).create({
      profileId: profile.id,
      entryId: 'story-fog',
      question: 'Tell us about a time you took the lead.',
      kind: 'a-time-when',
      theme: 'lead',
      drafted: 'I led the crossing through thick fog.',
      filled: 'I took us across in thick fog.',
    });
    const letter = await new KeptLetters(db).keep({
      jobId: 'job-ferry',
      profileId: profile.id,
      posting: 'a'.repeat(64),
      profile: profile.updatedAt,
      at: 1,
      job: { title: 'Deck Officer', company: 'Harbour Ferries', place: 'Leith' },
      frame: {
        date: '12 December 2026',
        to: ['Harbour Ferries'],
        greeting: 'Dear hiring team at Harbour Ferries,',
        signOff: 'Kind regards,',
        name: 'Ines Marlow',
      },
      paragraphs: [{ words: `Because of ${name}.`, flags: [] }],
      planted: [],
    });
    return { profile, own, file, change, letter };
  }
  const shared = () =>
    new BankRepository(db).create({
      shelf: 'answers',
      profileId: null,
      question: 'Will you need visa sponsorship?',
      words: 'No',
      category: 'visa-sponsorship',
    });
  const settings = () => new SettingsRepository(db);

  it('takes out its details, file, own answers, drafts and letters, and puts them back', async () => {
    const everyone = await shared();
    const pilot = await kept('Pilotage roles');
    clock += 1;
    const deck = await kept('Deck roles');
    await settings().set('profileInUse', deck.profile.id);

    const taken = await profiles.takeOut(pilot.profile.id);
    expect(taken).toEqual({
      profile: pilot.profile,
      entries: [pilot.own],
      files: [pilot.file],
      changes: [pilot.change],
      letters: [pilot.letter],
    });
    expect(await profiles.get(pilot.profile.id)).toBeUndefined();
    expect(await db.bank.toArray()).toEqual(expect.arrayContaining([everyone, deck.own]));
    expect(await db.bank.count()).toBe(2);
    expect(await db.files.toArray()).toEqual([deck.file]);
    expect(await db.changes.toArray()).toEqual([deck.change]);
    expect(await db.letters.toArray()).toEqual([deck.letter]);
    expect(await settings().get('profileInUse')).toBe(deck.profile.id);

    if (taken === undefined) throw new Error('Nothing was taken out');
    await profiles.putBack(taken);
    expect(await profiles.get(pilot.profile.id)).toEqual(pilot.profile);
    expect(await db.bank.count()).toBe(3);
    expect(await db.files.count()).toBe(2);
    expect(await db.changes.count()).toBe(2);
    expect(await db.letters.count()).toBe(2);
    expect(await settings().get('profileInUse')).toBe(deck.profile.id);
  });

  it('leaves nothing of the Jobs list as it was left, which says why a job fits them', async () => {
    const pilot = await kept('Pilotage roles');
    await db.board.put({ name: LIST_AS_LEFT } as KeptAsLeft);
    await profiles.takeOut(pilot.profile.id);
    expect(await db.board.toArray()).toEqual([]);
  });

  it('gives forms the one made most recently of the rest, and the first back with it', async () => {
    const first = await kept('First');
    clock += 1;
    const second = await kept('Second');
    clock += 1;
    const third = await kept('Third');
    // Changed last, so most recently changed isn't most recently made.
    clock += 1;
    await profiles.update(second.profile.id, { headline: 'Edited' });
    await settings().set('profileInUse', first.profile.id);

    const taken = await profiles.takeOut(first.profile.id);
    expect(taken?.inUseNow?.id).toBe(third.profile.id);
    expect(await settings().get('profileInUse')).toBe(third.profile.id);

    if (taken === undefined) throw new Error('Nothing was taken out');
    await profiles.putBack(taken);
    expect(await settings().get('profileInUse')).toBe(first.profile.id);
  });

  it('leaves none in use where the last one goes, and nothing to take where it’s gone', async () => {
    const only = await kept('Only');
    await settings().set('profileInUse', only.profile.id);
    const taken = await profiles.takeOut(only.profile.id);
    expect(taken?.inUseNow).toBeNull();
    expect(await settings().get('profileInUse')).toBeNull();
    expect(await profiles.takeOut(only.profile.id)).toBeUndefined();
  });
});

describe('making a profile', () => {
  const nextRole = { words: 'Pilotage, on the coast.', taps: ['place'], source: 'typed' } as const;

  it('makes an empty one, with what they want next kept under it', async () => {
    const made = await profiles.make({ name: 'Pilotage roles', nextRole });
    expect(made).toMatchObject({ name: 'Pilotage roles', experience: [], contact: { email: '' } });
    expect(await new BankRepository(db).nextRoleFor(made.id)).toMatchObject({
      profileId: made.id,
      words: 'Pilotage, on the coast.',
      taps: ['place'],
    });
    expect(await db.files.count()).toBe(0);
  });

  it('copies every detail and the resume file, and nothing told under the first alone', async () => {
    const first = await profiles.create({
      name: 'Deck roles',
      headline: 'Deck officer',
      contact: { fullName: 'Linnea Haverkamp', email: 'linnea@example.com' },
    });
    const files = new FilesRepository(db);
    const file = await files.keepResume(
      first.id,
      new File([new Uint8Array([37, 80, 68, 70])], 'deck.pdf', { type: 'application/pdf' }),
    );
    await new BankRepository(db).saveNextRole({
      profileId: first.id,
      words: 'A bigger ship.',
      taps: [],
      source: 'typed',
    });
    clock += 1;

    const copy = await profiles.make({ name: 'Pilotage roles', copyOf: first.id });
    expect(copy).toMatchObject({ name: 'Pilotage roles', headline: 'Deck officer' });
    expect(copy.contact).toEqual(first.contact);
    expect(await files.resumeOf(copy.id)).toMatchObject({
      profileId: copy.id,
      name: 'deck.pdf',
      data: file?.data,
    });
    expect(await files.resumeOf(first.id)).toEqual(file);
    expect(await new BankRepository(db).nextRoleFor(copy.id)).toBeUndefined();
  });

  it('makes nothing where the one to copy is gone', async () => {
    await expect(
      profiles.make({ name: 'Pilotage roles', copyOf: 'gone', nextRole }),
    ).rejects.toBeInstanceOf(RecordNotFoundError);
    expect(await db.profiles.count()).toBe(0);
    expect(await db.bank.count()).toBe(0);
  });
});
