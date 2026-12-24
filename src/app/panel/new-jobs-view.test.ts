import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import type { FitOf } from '../feed/fit-scores';
import type { Listing } from '../../jobs/job';
import { JobsRepository } from '../../jobs/jobs-repository';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { newJobFits } from './new-job-fits';
import { keptView, type NewJob } from './new-jobs';

/* The new jobs and their fits as the side panel keeps them read, over a real database. */

let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => {
  logged.push({ level, message });
});

let db: AppDb | undefined;
let stop: (() => void) | undefined;
afterEach(async () => {
  stop?.();
  stop = undefined;
  logged = [];
  if (db === undefined) return;
  db.close();
  await Dexie.delete(db.name);
  db = undefined;
});
afterAll(restoreLog);

const listing = (at: number, title: string): Listing => ({
  source: 'lever',
  sourceId: `harbour-ferries/${String(at)}`,
  title,
  company: 'Harbour Ferries',
  place: 'Ystad, Sweden',
  listing: `https://jobs.lever.co/harbour-ferries/${String(at)}`,
});

/** Ten points for each of a posting's terms. */
const ten: FitOf = ({ terms }) => ({ score: 10 * terms.length, fits: [], gaps: [], words: [] });

function stores() {
  const opened = new AppDb(crypto.randomUUID());
  db = opened;
  const posted = (jobId: string, ...lines: string[]) =>
    opened.postings.put({
      jobId,
      from: `lever|${jobId}`,
      stamp: '0'.repeat(64),
      parts: [{ headings: ['Requirements'], lines }],
    });
  return {
    posted,
    jobs: new JobsRepository(opened),
    settings: new SettingsRepository(opened),
    postingsOf: (ids: readonly string[]) => opened.postings.bulkGet([...ids]),
  };
}

/** Each new job's title, with its score where it has one, as the view has them now. */
const now = (view: ReturnType<typeof keptView>) => {
  const kept = view.value();
  return typeof kept === 'object'
    ? kept.since.map(({ id, title }) => [title, kept.fits?.get(id)])
    : kept;
};

describe('the new jobs as the side panel reads them', () => {
  it('gives a job its fit once its posting comes in after it, as a refresh keeps the two', async () => {
    const { jobs, settings, posted, postingsOf } = stores();
    const fitsOf = newJobFits({ fitInUse: () => Promise.resolve({ of: ten }), postingsOf });
    const view = keptView(jobs, settings, { fitsOf });
    stop = view.subscribe(() => undefined);
    const kept = await jobs.keep(listing(1, 'Harbour Pilot'));
    await vi.waitFor(() => {
      expect(now(view)).toEqual([['Harbour Pilot', undefined]]);
    });
    await posted(kept.id, 'Tidal modelling', 'Sonar mapping');
    await vi.waitFor(() => {
      expect(now(view)).toEqual([['Harbour Pilot', 20]]);
    });
  });

  it('measures the jobs again as the profile they’re read against changes', async () => {
    const { jobs, settings, posted, postingsOf } = stores();
    // No profile till one is in use, as setup makes it.
    const fitInUse = async () =>
      (await settings.get('profileInUse')) === null ? undefined : { of: ten };
    const view = keptView(jobs, settings, { fitsOf: newJobFits({ fitInUse, postingsOf }) });
    stop = view.subscribe(() => undefined);
    const kept = await jobs.keep(listing(1, 'Harbour Pilot'));
    await posted(kept.id, 'Tidal modelling');
    await vi.waitFor(() => {
      expect(view.value()).toEqual({
        since: [expect.objectContaining({ id: kept.id })],
        any: true,
      });
    });
    await settings.set('profileInUse', 'profile-1');
    await vi.waitFor(() => {
      expect(now(view)).toEqual([['Harbour Pilot', 10]]);
    });
  });

  it('works out the newest hundred alone', async () => {
    const { settings } = stores();
    const many = Array.from({ length: 130 }, (_, at): NewJob => ({
      id: `n${String(at)}`,
      title: 'Port Clerk',
      company: 'Harbour Ferries',
      place: '',
    }));
    const fitsOf = vi.fn(() => Promise.resolve(new Map<string, number>()));
    const jobs = { keptSince: () => Promise.resolve(many), count: () => Promise.resolve(130) };
    const view = keptView(jobs as unknown as JobsRepository, settings, { fitsOf });
    stop = view.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(now(view)).toHaveLength(130);
    });
    expect(fitsOf).toHaveBeenLastCalledWith(many.slice(0, 100));
  });

  it('gives the jobs without fits where those can’t be read, and logs it once', async () => {
    const { jobs, settings } = stores();
    const fitsOf = () => Promise.reject(new Error('The profile is locked.'));
    const view = keptView(jobs, settings, { fitsOf });
    stop = view.subscribe(() => undefined);
    await jobs.keep(listing(1, 'Harbour Pilot'));
    await jobs.keep(listing(2, 'Deck Officer'));
    await vi.waitFor(() => {
      expect(now(view)).toHaveLength(2);
    });
    expect(view.value()).not.toHaveProperty('fits');
    expect(logged).toEqual([
      { level: 'warn', message: 'Side panel: the new jobs’ fits couldn’t be read' },
    ]);
  });
});
