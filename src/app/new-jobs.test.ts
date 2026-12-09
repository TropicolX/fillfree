import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { JobsRepository } from '../jobs/jobs-repository';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { newJobs } from './new-jobs';

/* The feed's new jobs, over a database of its own and made-up listings. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const listing = (id: string) => ({
  source: 'remote-ok',
  sourceId: id,
  title: `Fleet Planner ${id}`,
  company: 'Northwind Freight',
  place: 'Ystad, Sweden',
  listing: `https://remote-ok.example/jobs/${id}`,
});

describe('the feed’s new jobs', () => {
  it('counts the jobs kept since the person looked, as more are kept, and none once they look', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    let now = 1_000;
    const settings = new SettingsRepository(db);
    const jobs = new JobsRepository(db, { now: () => now });
    await jobs.keep(listing('1'));
    const fresh = newJobs(settings, jobs, () => now);
    let heard = 0;
    const stop = fresh.subscribe(() => {
      heard += 1;
    });

    // Never looked: every job is new.
    await expect.poll(() => fresh.count()).toBe(1);
    now = 2_000;
    await jobs.keep(listing('2'));
    await expect.poll(() => fresh.count()).toBe(2);
    fresh.seen();
    await expect.poll(() => fresh.count()).toBe(0);
    expect(await settings.get('feedSeenAt')).toBe(2_000);
    now = 3_000;
    await jobs.keep(listing('3'));
    await expect.poll(() => fresh.count()).toBe(1);
    expect(heard).toBeGreaterThanOrEqual(4);
    stop();
  });

  it('counts again after a count that failed, as when the database closed under the page', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    let asked = 0;
    const fresh = newJobs(
      new SettingsRepository(db),
      {
        newSince: () => {
          asked += 1;
          return asked === 1 ? Promise.reject(new Error('Database closed.')) : Promise.resolve(3);
        },
      },
      Date.now,
      10,
    );
    const stop = fresh.subscribe(() => undefined);

    await expect.poll(() => fresh.count()).toBe(3);
    expect(asked).toBeGreaterThanOrEqual(2);
    stop();
  });
});
