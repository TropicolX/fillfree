import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STARTUP_JOBS, STARTUP_JOBS_KEY } from '../../job-board/startup-jobs';
import { SecretStore } from '../../secrets/secret-store';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { startupJobsKey, type StartupJobsNow } from './startup-jobs-key';

/* A person's own key for Startup Jobs: tried, kept, taken away and put back. */

let db: AppDb;
let settings: SettingsRepository;
let secrets: SecretStore;
/** What it was asked, with which key, and what it answers with: nothing where it can't be had. */
let asked: { address: string; key: string | null }[];
let status: number | undefined;
let ask: ReturnType<typeof vi.fn<() => Promise<unknown>>>;
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  settings = new SettingsRepository(db);
  secrets = new SecretStore();
  asked = [];
  status = 200;
  ask = vi.fn<() => Promise<unknown>>(() => Promise.resolve(true));
});
afterEach(async () => {
  await secrets.delete(STARTUP_JOBS_KEY);
  db.close();
  await Dexie.delete(db.name);
});

const send: typeof fetch = (input, init) => {
  const address = input instanceof Request ? input.url : input.toString();
  asked.push({ address, key: new Headers(init?.headers).get('authorization') });
  if (status === undefined) return Promise.reject(new TypeError('Failed to fetch'));
  return Promise.resolve(new Response('{}', { status }));
};
const service = () => startupJobsKey({ db, settings, secrets, ask, send });

const DAY = 24 * 60 * 60 * 1000;
/** Startup Jobs' own row, as the background keeps how its reading stands. */
const stands = (over: { read?: Record<string, { wholeAt?: number }>; refused?: boolean } = {}) =>
  db.board.put({ name: STARTUP_JOBS, read: {}, refused: false, ...over });
const inCountry = (id: string, country: string) =>
  db.startupJobs.put({
    id,
    employer: { name: 'kelpline-ports', company: 'Kelpline Ports' },
    job: { job: `sj-${id}`, countries: [country], regions: [] } as never,
    readAt: 1,
  });

/** How it stands once it's read, and is as it's waited for. */
async function standsAt(expected: StartupJobsNow) {
  const { now } = service();
  const stop = now.subscribe(() => undefined);
  await vi.waitFor(() => {
    expect(now.value()).toEqual(expected);
  });
  stop();
}

describe('a person’s own key for Startup Jobs', () => {
  it('is kept once Startup Jobs takes it, and its jobs are asked for', async () => {
    await stands({ read: { 'all:SE': { wholeAt: 5 } }, refused: true });
    expect(await service().keep('sj_harbour')).toBe('kept');
    expect(asked).toEqual([
      { address: 'https://api.startup.jobs/v1/jobs?limit=1', key: 'Bearer sj_harbour' },
    ]);
    expect(await secrets.get(STARTUP_JOBS_KEY)).toBe('sj_harbour');
    // The one before it was refused: this one is tried, and what's been read stays read.
    expect(await db.board.get(STARTUP_JOBS)).toEqual({
      name: STARTUP_JOBS,
      read: { 'all:SE': { wholeAt: 5 } },
      refused: false,
    });
    expect(ask).toHaveBeenCalledOnce();
  });

  it('isn’t kept where it’s refused, nor sent where no key is written so', async () => {
    for (const refusal of [401, 403]) {
      status = refusal;
      expect(await service().keep('sj_old')).toBe('refused');
    }
    expect(asked).toHaveLength(2);
    expect(await service().keep('sj harbour')).toBe('refused');
    expect(await service().keep('sj_härbour')).toBe('refused');
    expect(asked).toHaveLength(2);
    expect(await secrets.get(STARTUP_JOBS_KEY)).toBeUndefined();
    expect(ask).not.toHaveBeenCalled();
  });

  it('isn’t kept where Startup Jobs can’t say, and leaves the one before it', async () => {
    await secrets.set(STARTUP_JOBS_KEY, 'sj_before');
    for (const answer of [undefined, 429, 500]) {
      status = answer;
      expect(await service().keep('sj_harbour')).toBe('unreached');
    }
    expect(await secrets.get(STARTUP_JOBS_KEY)).toBe('sj_before');
  });

  it('is kept where the background can’t be asked, which reads it later', async () => {
    ask.mockRejectedValue(new Error('No background here.'));
    expect(await service().keep('sj_harbour')).toBe('kept');
  });

  it('goes at a word, and comes back with what undoes that', async () => {
    await secrets.set(STARTUP_JOBS_KEY, 'sj_harbour');
    const putBack = await service().remove();
    expect(await secrets.get(STARTUP_JOBS_KEY)).toBeUndefined();
    expect(ask).not.toHaveBeenCalled();
    await putBack();
    expect(await secrets.get(STARTUP_JOBS_KEY)).toBe('sj_harbour');
    expect(ask).toHaveBeenCalledOnce();
    // It was taken when it was saved, so it isn't tried again.
    expect(asked).toEqual([]);
  });

  it('says how it stands, with the jobs here from the countries chosen', async () => {
    const at = Date.now();
    await settings.set('boardPlaces', ['SE', 'NO']);
    await standsAt({ key: 'none', isRead: true, jobs: 0, coming: true });
    await secrets.set(STARTUP_JOBS_KEY, 'sj_harbour');
    await inCountry('1', 'SE');
    await inCountry('2', 'NO');
    // Its feed was read for both, and with the key only one has been.
    const feeds = { 'feed:SE': { wholeAt: at }, 'feed:NO': { wholeAt: at } };
    await stands({ read: { ...feeds, 'all:SE': { wholeAt: at }, 'all:NO': {} } });
    await standsAt({ key: 'kept', isRead: true, jobs: 2, coming: true });
    await stands({ read: { 'all:SE': { wholeAt: at }, 'all:NO': { wholeAt: at - 6 * DAY } } });
    await standsAt({ key: 'kept', isRead: true, jobs: 2, coming: false });
    // What a reading that long ago brought goes, so its country is read as for the first time.
    await stands({ read: { 'all:SE': { wholeAt: at }, 'all:NO': { wholeAt: at - 8 * DAY } } });
    await standsAt({ key: 'kept', isRead: true, jobs: 2, coming: true });
    await stands({ refused: true });
    await standsAt({ key: 'refused', isRead: true, jobs: 2, coming: true });
  });

  it('counts none in a country left out of everywhere', async () => {
    await settings.set('boardPlaces', ['everywhere', 'but:DE']);
    await inCountry('1', 'SE');
    await inCountry('2', 'DE');
    await stands({ read: { 'all:everywhere': { wholeAt: Date.now() } } });
    await standsAt({ key: 'none', isRead: true, jobs: 1, coming: false });
  });

  it('says where it’s read for no place they chose', async () => {
    await standsAt({ key: 'none', isRead: false, jobs: 0, coming: false });
    // The jobs that name no country are the board's alone: Startup Jobs is asked by country.
    await settings.set('boardPlaces', ['unsaid']);
    await secrets.set(STARTUP_JOBS_KEY, 'sj_harbour');
    await standsAt({ key: 'kept', isRead: false, jobs: 0, coming: false });
  });
});
