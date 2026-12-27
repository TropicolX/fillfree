import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { asksIn, jobsIn, packed } from './file';
import type { BoardEmployer, BoardJob } from './job';
import { STARTUP_JOBS_CHANGED } from './startup-jobs';
import { besides, startupJobsFile } from './startup-jobs-file';

/* Startup Jobs' jobs as a file beside the hosted ones, from what the browser keeps. */

const KELPLINE = { name: 'kelpline-ports', company: 'Kelpline Ports' };
const HARBOUR = { name: 'harbour-ferries', company: 'Harbour Ferries' };
const ASKS = {
  title: ['software', 'engineer'],
  terms: [{ key: 'sonar', shown: 'Sonar', weight: 1, asked: true }],
  years: 3,
  languages: [],
};
const job = (id: number, over: Partial<BoardJob> = {}): BoardJob => ({
  job: `software-engineer-${String(id)}`,
  title: `Software Engineer ${String(id)}`,
  places: ['Ystad, Sweden'],
  countries: ['SE'],
  regions: [],
  remote: false,
  ...over,
});

let db: AppDb;
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

/** Keeps some, and says when they last changed. */
async function keep(at: number, ...rows: [typeof KELPLINE, BoardJob][]) {
  await db.startupJobs.clear();
  await db.startupJobs.bulkPut(
    rows.map(([employer, one]) => ({
      id: one.job.replace(/\D/g, ''),
      employer,
      job: one,
      readAt: at,
    })),
  );
  await db.board.put({ name: STARTUP_JOBS_CHANGED, changedAt: at });
}

describe('the file of Startup Jobs’ jobs', () => {
  it('has every one that’s kept, with its employer and what it asks', async () => {
    await keep(5, [KELPLINE, job(1)], [HARBOUR, job(2)], [KELPLINE, job(3, { asks: ASKS })]);
    const { at, file } = await startupJobsFile(db);
    expect(at).toBe(5);
    expect(
      jobsIn(file).map(({ job, employer }) => [job, employer.board, employer.company]),
    ).toEqual([
      ['software-engineer-1', 'startup-jobs', 'Kelpline Ports'],
      ['software-engineer-3', 'startup-jobs', 'Kelpline Ports'],
      ['software-engineer-2', 'startup-jobs', 'Harbour Ferries'],
    ]);
    expect([0, 1].map((place) => asksIn(file)(place)?.years)).toEqual([undefined, 3]);
  });

  it('is the one read before until what’s kept changes', async () => {
    expect(await startupJobsFile(db)).toMatchObject({ at: 0, file: { jobs: [] } });
    await keep(5, [KELPLINE, job(1)]);
    const read = await startupJobsFile(db);
    expect(await startupJobsFile(db, read)).toBe(read);
    await keep(6, [KELPLINE, job(1)], [HARBOUR, job(2)]);
    const again = await startupJobsFile(db, read);
    expect(again.file.jobs).toHaveLength(2);
    expect(again.of).not.toBe(read.of);
  });
});

describe('the ones listed beside the hosted files', () => {
  const at = (employer: typeof KELPLINE, ...jobs: BoardJob[]) =>
    packed([{ employer: { board: 'startup-jobs', ...employer }, jobs }]);
  const hosted = (company: string, ...jobs: BoardJob[]) => {
    const employer: BoardEmployer = { board: 'lever', name: 'theirs', company };
    return packed([
      { employer: { board: 'ashby', name: 'other', company: 'Other' }, jobs },
      { employer, jobs },
    ]);
  };
  const names = (file: ReturnType<typeof packed>) => jobsIn(file).map(({ title }) => title);

  it('are in the places chosen, or anywhere at all where that’s everywhere', () => {
    const inGermany = job(2, { countries: ['DE'] });
    const file = at(KELPLINE, job(1), inGermany, job(3, { countries: ['SE', 'NO'] }));
    expect(names(besides(file, ['NO', 'DK'], []))).toEqual(['Software Engineer 3']);
    expect(names(besides(file, ['SE'], []))).toHaveLength(2);
    expect(names(besides(file, ['everywhere', 'but:SE'], []))).toHaveLength(3);
    expect(names(besides(file, [], []))).toEqual([]);
  });

  it('aren’t the ones on their employer’s own board too, by its name and theirs', () => {
    const file = at(KELPLINE, job(1), job(2));
    const theirs = hosted('Kelpline Ports GmbH', job(9, { title: 'Software Engineer 1' }));
    expect(names(besides(file, ['SE'], [theirs]))).toEqual(['Software Engineer 2']);
    // The same title at another company is another job.
    const others = hosted('Kelpline', job(9, { title: 'Software Engineer 1' }));
    expect(names(besides(file, ['SE'], [others]))).toHaveLength(2);
  });

  it('stay where they’ve kept them, wherever else they’re listed, in the places chosen', () => {
    const file = at(KELPLINE, job(1), job(2));
    const theirs = hosted('Kelpline Ports', job(1), job(2));
    const kept = new Set(['startup-jobs|1', 'lever|2']);
    expect(names(besides(file, ['SE'], [theirs], kept))).toEqual(['Software Engineer 1']);
    expect(names(besides(file, ['NO'], [theirs], kept))).toEqual([]);
  });

  it('are still there where their employer’s own is in another country', () => {
    const file = at(KELPLINE, job(1), job(2, { countries: [] }));
    const inCountry = (...countries: string[]) =>
      hosted('Kelpline Ports', job(1, { countries }), job(2, { countries }));
    const left = (...others: ReturnType<typeof packed>[]) =>
      names(besides(file, ['everywhere'], others));
    expect(left(inCountry('DE'))).toEqual(['Software Engineer 1']);
    expect(left(inCountry('DE'), inCountry('NO', 'SE'))).toEqual([]);
    expect(left(inCountry('NO', 'SE'), inCountry('DE'))).toEqual([]);
    // One that says no country could be there.
    expect(left(inCountry())).toEqual([]);
  });
});
