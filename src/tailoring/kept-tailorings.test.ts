import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { readKey } from '../jobs/fit/kept-reads';
import { LONGEST_SUMMARY } from '../profiles/profile';
import { MOST_TEXT } from '../research/ai-hooks';
import { AppDb } from '../storage/db';
import type { Change } from './changes';
import { KeptTailorings, type ToKeep } from './kept-tailorings';
import { flagsOf } from './traced';

const dbs: AppDb[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

function kept() {
  const db = new AppDb(crypto.randomUUID());
  dbs.push(db);
  return { db, tailorings: new KeptTailorings(db) };
}

const STAMP = 'a'.repeat(64);
const PROFILE = { id: 'p1', updatedAt: 10 };
const TERMS = [{ key: 'rota', shown: 'rotas', weight: 3, asked: true }];

const CHANGES: Change[] = [
  { kind: 'order', of: { part: 'skills' }, by: TERMS, leads: ['Driver rotas'] },
  {
    kind: 'rewrite',
    at: { part: 'job', id: 'x1', line: 0 },
    words: 'Planned driver rotas for three depots',
    answers: 'Plan driver rotas and cover for sickness.',
    flags: [],
  },
  {
    kind: 'rewrite',
    at: { part: 'summary' },
    words: 'Route planner with 40% fewer late vans',
    answers: 'Keep late deliveries to a minimum.',
    flags: [{ kind: 'figure', what: '40%' }],
  },
  {
    kind: 'story',
    entry: 'e1',
    under: { part: 'job', id: 'x1' },
    words: 'Moved every route from a flooded depot in one night',
    answers: 'Calm problem solving when plans change at short notice.',
    flags: [{ kind: 'unconfirmed', what: 'one night', fact: 'moved every route in one night' }],
    by: TERMS,
  },
];

const tailoring = (more: Partial<ToKeep> = {}): ToKeep => ({
  jobId: 'job-1',
  profileId: PROFILE.id,
  posting: STAMP,
  profile: PROFILE.updatedAt,
  at: 100,
  job: { title: 'Transport Planner', company: 'Practice Studio' },
  asked: true,
  changes: CHANGES,
  on: [true, true, false, false],
  planted: [],
  ...more,
});

describe('a kept tailoring', () => {
  it('comes back with its choices while the posting and the profile are as they were', async () => {
    const { tailorings } = kept();
    await tailorings.keep(tailoring());
    expect(await tailorings.of('job-1', PROFILE, STAMP)).toEqual({
      kept: { ...tailoring(), key: readKey('job-1', 'p1') },
    });
  });

  it('is out of date once the posting or the profile has changed', async () => {
    const { tailorings } = kept();
    await tailorings.keep(tailoring());
    expect(await tailorings.of('job-1', PROFILE, 'b'.repeat(64))).toEqual({ changed: true });
    expect(await tailorings.of('job-1', { id: 'p1', updatedAt: 11 }, STAMP)).toEqual({
      changed: true,
    });
    expect(await tailorings.of('job-1', { id: 'p2', updatedAt: 10 }, STAMP)).toBeUndefined();
    expect(await tailorings.of('job-2', PROFILE, STAMP)).toBeUndefined();
  });

  it('keeps which changes are in use, one switch a change', async () => {
    const { tailorings } = kept();
    await tailorings.keep(tailoring());
    expect(await tailorings.choose('job-1', 'p1', [false, true, true, false])).toBe(true);
    const found = await tailorings.of('job-1', PROFILE, STAMP);
    expect(found && 'kept' in found && found.kept.on).toEqual([false, true, true, false]);

    // Not where the count is wrong, nor where nothing's kept.
    expect(await tailorings.choose('job-1', 'p1', [true])).toBe(false);
    expect(await tailorings.choose('job-2', 'p1', [true, true, true, true])).toBe(false);
    const after = await tailorings.of('job-1', PROFILE, STAMP);
    expect(after && 'kept' in after && after.kept.on).toEqual([false, true, true, false]);
  });

  it('refuses to keep a tailoring whose switches don’t match its changes', async () => {
    const { db, tailorings } = kept();
    await expect(tailorings.keep(tailoring({ on: [true] }))).rejects.toThrow();
    expect(await db.tailorings.count()).toBe(0);
  });

  it('keeps the most a tailoring can give', async () => {
    const { tailorings } = kept();
    // The longest summary, every word of it a figure or a name its truth doesn't have.
    const words = Array.from({ length: 1_400 }, (_, n) =>
      n % 2 ? `${String(n)}%` : `Qx${String(n)}`,
    )
      .join(' ')
      .slice(0, LONGEST_SUMMARY);
    const flags = flagsOf(words, { said: [], unconfirmed: [] });
    const terms = Array.from({ length: 30 }, (_, n) => ({
      key: `${String(n)}${'k'.repeat(MOST_TEXT - 3)}`,
      shown: `${String(n)}${'s'.repeat(MOST_TEXT - 3)}`,
      weight: n,
      asked: true,
    }));
    const changes: Change[] = [
      { kind: 'order', of: { part: 'skills' }, by: terms, leads: terms.map(({ shown }) => shown) },
      { kind: 'rewrite', at: { part: 'summary' }, words, answers: 'a'.repeat(MOST_TEXT), flags },
    ];
    // More than a hundred, which is more than this row held before.
    expect(flags.length).toBeGreaterThan(100);

    await tailorings.keep(tailoring({ changes, on: [true, false] }));
    const found = await tailorings.of('job-1', PROFILE, STAMP);
    expect(found && 'kept' in found && found.kept.changes).toEqual(changes);
  });

  it('lists a profile’s, newest first, leaving out what can’t be read', async () => {
    const { db, tailorings } = kept();
    await tailorings.keep(tailoring({ jobId: 'job-1', at: 100 }));
    await tailorings.keep(tailoring({ jobId: 'job-2', at: 300 }));
    await tailorings.keep(tailoring({ jobId: 'job-3', at: 200 }));
    await tailorings.keep(tailoring({ jobId: 'job-4', profileId: 'p2' }));
    // One kept before a change to its shape, say, that can't be read now.
    await db.table('tailorings').put({
      ...tailoring({ jobId: 'job-5' }),
      key: readKey('job-5', 'p1'),
      on: [],
    });

    const listed = await tailorings.ofProfile('p1');
    expect(listed.map(({ jobId }) => jobId)).toEqual(['job-2', 'job-3', 'job-1']);
    expect(await tailorings.of('job-5', PROFILE, STAMP)).toBeUndefined();
  });
});
