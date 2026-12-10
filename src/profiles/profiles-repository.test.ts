import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { AppDb } from '../storage/db';
import { RecordNotFoundError } from '../storage/entity-repository';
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
