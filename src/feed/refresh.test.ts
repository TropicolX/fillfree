import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import type { Listing } from '../jobs/job';
import { JobsRepository } from '../jobs/jobs-repository';
import { AppDb } from '../storage/db';
import { refresh } from './refresh';
import { EVERY_20_MINUTES, type Source } from './source';

/* The feed's refresh, over made-up sources and a database of its own. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const MINUTE = 60_000;

/** A made-up source by its key, giving these listings, every 20 minutes unless it says. */
function source(key: string, listings: Listing[] | Error, fetchEvery = EVERY_20_MINUTES): Source {
  return {
    id: key.split(':')[0] ?? key,
    key,
    terms: { name: key, linksBack: false, fetchEvery, key: 'none', links: 'listing' },
    jobs: () => (listings instanceof Error ? Promise.reject(listings) : Promise.resolve(listings)),
  };
}

const listing = (source: string, sourceId: string, more: Partial<Listing> = {}): Listing => ({
  source,
  sourceId,
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  place: 'Ystad, Sweden',
  listing: `https://${source}.example/jobs/${sourceId}`,
  ...more,
});

/** The refresh over these sources, with when each was read kept in memory. */
function feed(sources: Source[], now: () => number, keep?: (each: Listing) => Promise<unknown>) {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  const jobs = new JobsRepository(db);
  const readAt: Record<string, number> = {};
  const run = () =>
    refresh({
      sources: () => Promise.resolve(sources),
      keep: keep ?? ((each) => jobs.keep(each)),
      readAt: () => Promise.resolve({ ...readAt }),
      wasRead: (key, at) => {
        readAt[key] = at;
        return Promise.resolve();
      },
      now,
    });
  return { run, jobs, readAt };
}

describe('the feed’s refresh', () => {
  it('reads each source that’s due, keeps what it gives, and waits its pace to read it again', async () => {
    let now = 100 * MINUTE;
    const { run, jobs, readAt } = feed(
      [
        source('greenhouse:northwind-freight', [listing('greenhouse', 'northwind-freight/1')]),
        source('remote-ok', [listing('remote-ok', '9', { title: 'Fleet Planner (Remote)' })]),
        // Its terms ask for once an hour.
        source('slow', [listing('slow', '1', { title: 'Deck Hand' })], 60 * MINUTE),
      ],
      () => now,
    );

    expect(await run()).toEqual({
      read: ['greenhouse:northwind-freight', 'remote-ok', 'slow'],
      kept: 3,
    });
    // The same job from two sources is one job.
    expect(await jobs.list()).toHaveLength(2);
    expect(readAt).toEqual({
      'greenhouse:northwind-freight': 100 * MINUTE,
      'remote-ok': 100 * MINUTE,
      slow: 100 * MINUTE,
    });

    now += 10 * MINUTE;
    expect((await run()).read).toEqual([]);
    now += 10 * MINUTE;
    expect((await run()).read).toEqual(['greenhouse:northwind-freight', 'remote-ok']);
    now += 40 * MINUTE;
    expect((await run()).read).toContain('slow');
  });

  it('reads the others where one source fails, and keeps the rest where one listing can’t be kept', async () => {
    const kept: string[] = [];
    const { run, readAt } = feed(
      [
        source('broken', new Error('The board is down.')),
        source('remote-ok', [listing('remote-ok', '1'), listing('remote-ok', '2')]),
      ],
      () => 5 * MINUTE,
      (each) => {
        if (each.sourceId === '1') return Promise.reject(new Error('Refused.'));
        kept.push(each.sourceId);
        return Promise.resolve();
      },
    );

    expect(await run()).toEqual({ read: ['broken', 'remote-ok'], kept: 1 });
    expect(kept).toEqual(['2']);
    // The one that failed waits its turn, as one that answered does.
    expect(readAt['broken']).toBe(5 * MINUTE);
  });

  it('reads every source due at the next ring, though the last ring was late or slow to get to it', async () => {
    let now = 100 * MINUTE;
    let clock = () => now;
    const { run } = feed(
      [
        source('slow-board', [listing('slow-board', '1')]),
        source('remote-ok', [listing('remote-ok', '1', { title: 'Deck Hand' })]),
        // Its terms ask for an hour between reads: never read a minute sooner.
        source('hourly', [listing('hourly', '1', { title: 'Mate' })], 60 * MINUTE),
      ],
      () => clock(),
    );
    // The first ring started a few seconds late, and each source took a few more to read.
    let read = 0;
    clock = () => now + 5_000 + 30_000 * read++;
    await run();

    // The next ring, on time: every 20-minute source is due, though a little under 20 minutes
    // have passed since it was last read.
    now = 120 * MINUTE;
    clock = () => now;
    expect((await run()).read).toEqual(['slow-board', 'remote-ok']);
    now = 159 * MINUTE;
    expect((await run()).read).not.toContain('hourly');
    now = 161 * MINUTE;
    expect((await run()).read).toContain('hourly');
  });
});
