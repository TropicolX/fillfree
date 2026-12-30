import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { boardId, Job, MOST_LISTINGS, type Application } from './job';
import { JobsRepository } from './jobs-repository';
import { matchOf } from './match';

/* Made-up jobs, as a board's feed lists them and an employer's own board holds them. */

const opened: AppDb[] = [];
function freshDb(): AppDb {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return db;
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const LISTING = {
  source: 'remote-harbour',
  sourceId: 'rh-90412',
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  place: 'Ystad, Sweden',
  listing: 'https://remote-harbour.example/jobs/rh-90412',
};
const FOUND = {
  state: 'found',
  posting: { board: 'lever', company: 'northwind-freight', job: 'a1', applying: false },
  address: 'https://jobs.lever.co/northwind-freight/a1/apply',
  from: 'lookup',
  at: 2_000,
} as const;

describe('the jobs fillfree keeps', () => {
  it('keeps a listing with where it was found, and doesn’t yet know where it’s applied to', async () => {
    const jobs = new JobsRepository(freshDb(), { now: () => 1_000, newId: () => 'j1' });

    expect(await jobs.keep(LISTING)).toEqual({
      id: 'j1',
      createdAt: 1_000,
      updatedAt: 1_000,
      ...LISTING,
      application: { state: 'unknown' },
      alsoOn: [],
      match: matchOf(LISTING),
      listed: [`${LISTING.source}|${LISTING.sourceId}`],
    });
  });

  it('keeps a listing once: seen again, it’s the same job with its words as they are now', async () => {
    let now = 1_000;
    const jobs = new JobsRepository(freshDb(), { now: () => now });
    const first = await jobs.keep(LISTING);
    await jobs.applyAt(first.id, FOUND);
    now = 3_000;

    const again = await jobs.keep({ ...LISTING, title: 'Senior Fleet Planner', place: 'Remote' });

    expect(await jobs.list()).toHaveLength(1);
    expect(again).toMatchObject({
      id: first.id,
      createdAt: 1_000,
      updatedAt: 3_000,
      title: 'Senior Fleet Planner',
      place: 'Remote',
      // What was found for it stays: the listing's words changed, not the employer's page.
      application: FOUND,
    });
    // The same name on another source is another listing.
    await jobs.keep({ ...LISTING, source: 'other-board' });
    expect(await jobs.list()).toHaveLength(2);
  });

  it('keeps what a listing’s source says of it as it says now, and none of what it stops saying', async () => {
    const jobs = new JobsRepository(freshDb());
    const facts = {
      postedAt: Date.UTC(2026, 10, 27, 9),
      workplace: 'hybrid',
      pay: { currency: 'SEK', min: 42000, max: 48000, per: 'month' },
    } as const;
    const first = await jobs.keep({ ...LISTING, ...facts });
    expect(first).toMatchObject(facts);

    const again = await jobs.keep({ ...LISTING, workplace: 'remote' });

    expect(again).toMatchObject({ id: first.id, workplace: 'remote' });
    expect(again).not.toHaveProperty('postedAt');
    expect(again).not.toHaveProperty('pay');
    expect(await jobs.get(first.id)).toEqual(again);
  });

  it('records where a job is applied to: found, one of several, or not found', async () => {
    const jobs = new JobsRepository(freshDb(), { now: () => 1_000 });
    const { id } = await jobs.keep(LISTING);

    expect((await jobs.applyAt(id, FOUND)).application).toEqual(FOUND);
    const several: Application = {
      state: 'several',
      choices: [
        { posting: FOUND.posting, title: 'Fleet Planner', place: 'Ystad, Sweden' },
        {
          posting: { ...FOUND.posting, job: 'a2' },
          title: 'Fleet Planner',
          place: 'Harbourtown, Ireland',
        },
      ],
      at: 2_000,
    };
    expect((await jobs.applyAt(id, several)).application).toEqual(several);
    expect((await jobs.applyAt(id, { state: 'missing', at: 2_500 })).application).toEqual({
      state: 'missing',
      at: 2_500,
    });
  });

  it('refuses a job that isn’t one: no title, an address that isn’t a web page, one choice called several', () => {
    const job = {
      id: 'j1',
      createdAt: 1,
      updatedAt: 1,
      ...LISTING,
      application: { state: 'unknown' },
    };

    expect(Job.safeParse(job).success).toBe(true);
    expect(Job.safeParse({ ...job, title: '' }).success).toBe(false);
    expect(Job.safeParse({ ...job, listing: 'javascript:alert(1)' }).success).toBe(false);
    expect(
      Job.safeParse({ ...job, application: { ...FOUND, address: 'ftp://jobs.example/a1' } })
        .success,
    ).toBe(false);
    expect(
      Job.safeParse({
        ...job,
        application: {
          state: 'several',
          choices: [{ posting: FOUND.posting, title: 'Fleet Planner', place: '' }],
          at: 1,
        },
      }).success,
    ).toBe(false);
  });

  describe('the same job from two sources', () => {
    /** The listing of the same job on an employer's own board. */
    const BOARD = {
      source: 'greenhouse-northwind',
      sourceId: '4417702',
      title: 'Senior Fleet Planner',
      company: 'Northwind Freight',
      place: 'Ystad',
      listing: 'https://job-boards.greenhouse.io/northwind/jobs/4417702',
    };
    const AGGREGATOR = {
      ...LISTING,
      title: 'Sr. Fleet Planner (Remote)',
      company: 'Northwind Freight, Inc.',
    };

    it('is kept once, its employer’s page first, with every source’s link', async () => {
      const jobs = new JobsRepository(freshDb());

      const pay = { currency: 'USD', min: 90000, per: 'year' } as const;
      await jobs.keep({ ...AGGREGATOR, workplace: 'remote', pay });
      const kept = await jobs.keep({ ...BOARD, postedAt: Date.UTC(2026, 10, 28) });

      expect(await jobs.list()).toHaveLength(1);
      expect(kept).toMatchObject({
        source: 'greenhouse-northwind',
        listing: BOARD.listing,
        title: 'Senior Fleet Planner',
        alsoOn: [{ source: 'remote-harbour', sourceId: 'rh-90412', listing: LISTING.listing }],
        // What it says of the job is the employer's page's too, and none of the other's.
        postedAt: Date.UTC(2026, 10, 28),
      });
      expect(kept).not.toHaveProperty('workplace');
      expect(kept).not.toHaveProperty('pay');
      // Seen again from either source, it's the same job; a new address on one is kept.
      await jobs.keep(BOARD);
      const moved = 'https://remote-harbour.example/jobs/rh-90412?moved=1';
      const again = await jobs.keep({ ...AGGREGATOR, listing: moved });
      expect(await jobs.list()).toHaveLength(1);
      expect(again.alsoOn).toEqual([
        { source: 'remote-harbour', sourceId: 'rh-90412', listing: moved },
      ]);
    });

    it('keeps the job it came to first where neither is the employer’s page, and two where they can’t be one', async () => {
      const jobs = new JobsRepository(freshDb());

      await jobs.keep(AGGREGATOR);
      const kept = await jobs.keep({
        ...AGGREGATOR,
        source: 'harbour-jobs',
        sourceId: 'hj-7',
        listing: 'https://harbour-jobs.example/7',
      });

      expect(kept).toMatchObject({
        source: 'remote-harbour',
        alsoOn: [{ source: 'harbour-jobs' }],
      });
      // The employer's page joins it too. Then two where they can't be one: one source's two
      // postings, two cities, or no company.
      await jobs.keep(BOARD);
      await jobs.keep({ ...BOARD, sourceId: '4417703', place: 'Malmö' });
      const elsewhere = 'https://remote-harbour.example/jobs/';
      await jobs.keep({ ...AGGREGATOR, sourceId: 'rh-3', place: 'Oslo', listing: `${elsewhere}3` });
      await jobs.keep({ ...AGGREGATOR, sourceId: 'rh-1', company: '', listing: `${elsewhere}1` });
      await jobs.keep({ ...AGGREGATOR, sourceId: 'rh-2', company: '', listing: `${elsewhere}2` });
      expect(await jobs.list()).toHaveLength(5);
    });

    it('is a job of its own where it could be either of two', async () => {
      const jobs = new JobsRepository(freshDb());
      // One employer's board lists the role in two towns; another source names no town.
      await jobs.keep(BOARD);
      await jobs.keep({ ...BOARD, sourceId: '4417703', place: 'Malmö' });

      await jobs.keep({ ...AGGREGATOR, place: '' });

      const all = await jobs.list();
      expect(all).toHaveLength(3);
      expect(all.every(({ alsoOn }) => alsoOn.length === 0)).toBe(true);
    });
  });

  describe('a job from the job board, as it’s opened', () => {
    const SAID = {
      source: 'lever',
      sourceId: 'northwind-freight/a1',
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      place: 'Ystad, Sweden',
      listing: 'https://jobs.lever.co/northwind-freight/a1',
      postedAt: 500,
      workplace: 'hybrid',
      pay: { currency: 'SEK', min: 42_000, per: 'month' },
    } as const;
    /** As the page lists it: with more than a job kept has, and no words to match it by. */
    const ON_BOARD = {
      ...Job.parse({
        ...SAID,
        id: boardId('lever|northwind-freight/a1'),
        createdAt: 500,
        updatedAt: 500,
      }),
      match: '',
      onBoard: true,
      said: { countries: ['SE'], regions: [], remote: false, visa: 'yes' },
    };

    it('is kept by the ID it’s listed by, at its place, and is no news', async () => {
      const jobs = new JobsRepository(freshDb(), { now: () => 9_000 });
      const kept = await jobs.keepFromBoard(ON_BOARD);

      expect(kept).toEqual({
        ...SAID,
        id: 'board|lever|northwind-freight/a1',
        createdAt: 500,
        updatedAt: 500,
        application: { state: 'unknown' },
        alsoOn: [],
        match: matchOf(SAID),
        listed: ['lever|northwind-freight/a1'],
      });
      expect(await jobs.list()).toEqual([kept]);
      expect(await jobs.newSince(0)).toBe(0);
      expect(await jobs.keptSince(0)).toEqual([]);
      // Opened again, it's the same one.
      expect((await jobs.keepFromBoard(ON_BOARD)).id).toBe(kept.id);
      expect(await jobs.list()).toHaveLength(1);
    });

    it('is kept where its name is the whole of a long address on its employer’s site', async () => {
      const page = `careers.northwind.example/ja/job/${'%E8%88%B9'.repeat(200)}`;
      const listing = { source: 'careers', sourceId: page, listing: `https://${page}` };
      const id = boardId(`careers|${page}`);
      const longest = { ...ON_BOARD, ...listing, id };
      const alone = new JobsRepository(freshDb());
      expect(await alone.keepFromBoard(longest)).toMatchObject({ id, sourceId: page });
      const beside = new JobsRepository(freshDb());
      await beside.keep(LISTING);
      expect(await beside.join(longest)).toMatchObject({ alsoOn: [listing] });
    });

    it('is kept with the other boards it’s on, and is one kept already by any of them', async () => {
      const jobs = new JobsRepository(freshDb());
      const { source, sourceId, listing } = LISTING;
      const also = { source, sourceId, listing };
      const kept = await jobs.keepFromBoard({ ...ON_BOARD, alsoOn: [also] });
      expect(kept).toMatchObject({ id: ON_BOARD.id, alsoOn: [also] });
      expect(await jobs.keep(LISTING)).toMatchObject({ id: ON_BOARD.id });
      expect(await jobs.list()).toHaveLength(1);
    });

    it('is the one it’s kept as from another board that has it, and has the rest of them then', async () => {
      const { source, sourceId, listing } = LISTING;
      const [also, third] = [
        { source, sourceId, listing },
        { source: 'harbour-list', sourceId: '3', listing: 'https://harbours.example/3' },
      ];
      const onAll = { ...ON_BOARD, alsoOn: [also, third] };
      // Its words there needn't be the same, as the board says it's one job.
      const jobs = new JobsRepository(freshDb(), { newId: () => 'mine' });
      await jobs.keep({ ...LISTING, title: 'Planner', place: 'Haarlem' });
      const kept = await jobs.keepFromBoard(onAll);
      expect(kept).toMatchObject({ id: 'mine', title: SAID.title, listing: SAID.listing });
      expect(kept.alsoOn).toEqual([also, third]);
      expect(await jobs.join(onAll)).toMatchObject({ id: 'mine', alsoOn: [also, third] });
      expect(await jobs.list()).toHaveLength(1);
    });

    it('is the one it’s kept as itself, where another is kept as its listing on another board', async () => {
      let made = 0;
      const jobs = new JobsRepository(freshDb(), { newId: () => String((made += 1)) });
      const { sourceId, listing } = LISTING;
      // Before its own by name, as the store finds them.
      const alsoOn = [{ source: 'a-list', sourceId, listing }];
      const other = await jobs.keep({ ...LISTING, source: 'a-list', title: 'Planner' });
      await jobs.keepFromBoard(ON_BOARD);
      expect(await jobs.keepFromBoard({ ...ON_BOARD, alsoOn })).toMatchObject({
        id: ON_BOARD.id,
        alsoOn: [],
      });
      expect(await jobs.get(other.id)).toMatchObject({ title: 'Planner', alsoOn: [] });
    });

    it('is another job than one of its own board’s that’s kept as its listing on another', async () => {
      const { source, sourceId, listing } = LISTING;
      const alsoOn = [{ source, sourceId, listing }];
      const jobs = new JobsRepository(freshDb());
      // Two there of one title in one place: the listing was joined to the first, and is the second's.
      const [first, second] = ['a1', 'b2'].map((name) => ({
        ...ON_BOARD,
        ...{
          id: boardId(`lever|northwind-freight/${name}`),
          sourceId: `northwind-freight/${name}`,
        },
      }));
      if (first === undefined || second === undefined) throw new Error('There are two');
      const kept = await jobs.keepFromBoard({ ...first, alsoOn });
      expect(await jobs.join({ ...second, alsoOn })).toBeUndefined();
      const other = await jobs.keepFromBoard({ ...second, alsoOn });
      // That stays with the one that has it.
      expect(other).toMatchObject({ id: second.id, alsoOn: [] });
      expect(await jobs.get(kept.id)).toEqual(kept);
    });

    it('is another job than one kept from a board that has it by another name', async () => {
      const { source, listing } = LISTING;
      const alsoOn = [{ source, sourceId: 'rh-90413', listing: `${listing}3` }];
      const jobs = new JobsRepository(freshDb(), { newId: () => 'mine' });
      await jobs.keep(LISTING);
      expect(await jobs.join({ ...ON_BOARD, alsoOn })).toBeUndefined();
      expect(await jobs.keepFromBoard({ ...ON_BOARD, alsoOn })).toMatchObject({ id: ON_BOARD.id });
      expect(await jobs.list()).toHaveLength(2);
    });

    it('is joined with every board it’s on, as far as there’s room for them', async () => {
      const others = Array.from({ length: MOST_LISTINGS - 1 }, (_, at) => ({
        ...{ source: `list-${String(at)}`, sourceId: '1', listing: 'https://harbours.example/1' },
      }));
      const jobs = new JobsRepository(freshDb(), { newId: () => 'mine' });
      await jobs.keep(LISTING);
      const full = [...others, { ...others[0], source: 'one-more' } as (typeof others)[number]];
      expect(await jobs.join({ ...ON_BOARD, alsoOn: full })).toBeUndefined();
      const joined = await jobs.join({ ...ON_BOARD, alsoOn: others });
      expect(joined?.alsoOn).toHaveLength(MOST_LISTINGS);
      // One on a board more than there's room for is still the one it's kept as.
      const again = await jobs.join({ ...ON_BOARD, alsoOn: full });
      expect(again).toEqual({ ...joined, updatedAt: again?.updatedAt });
    });

    it('is the job it’s kept as already, where the feed found it first', async () => {
      const jobs = new JobsRepository(freshDb(), { newId: () => 'mine' });
      await jobs.keep(LISTING);
      expect(await jobs.keepFromBoard(ON_BOARD)).toMatchObject({
        id: 'mine',
        listing: SAID.listing,
        alsoOn: [{ source: 'remote-harbour' }],
      });
      expect(await jobs.newSince(0)).toBe(1);
      expect(await jobs.list()).toHaveLength(1);
    });

    it('is joined to the one it’s kept as already, and kept as none where there isn’t one', async () => {
      const jobs = new JobsRepository(freshDb(), { newId: () => 'mine' });
      expect(await jobs.join(ON_BOARD)).toBeUndefined();
      expect(await jobs.list()).toEqual([]);
      await jobs.keep(LISTING);
      const joined = await jobs.join(ON_BOARD);
      expect(joined).toMatchObject({ id: 'mine', listing: SAID.listing });
      expect(await jobs.list()).toEqual([joined]);
    });
  });

  it('lists every job the one first kept last first', async () => {
    let now = 1_000;
    const jobs = new JobsRepository(freshDb(), { now: () => now });
    await jobs.keep({ ...LISTING, sourceId: 'a', title: 'Deck Hand' });
    now = 2_000;
    await jobs.keep({ ...LISTING, sourceId: 'b', title: 'Mate' });
    now = 3_000;
    // Seen again, the first keeps its place: it was first kept first.
    await jobs.keep({ ...LISTING, sourceId: 'a', title: 'Deck Hand' });

    expect((await jobs.newestFirst()).map(({ title }) => title)).toEqual(['Mate', 'Deck Hand']);
  });

  it('lists the jobs first kept after a moment, the last kept first', async () => {
    let now = 1_000;
    const jobs = new JobsRepository(freshDb(), { now: () => now });
    await jobs.keep({ ...LISTING, sourceId: 'a', title: 'Deck Hand' });
    now = 2_000;
    await jobs.keep({ ...LISTING, sourceId: 'b', title: 'Mate' });
    now = 3_000;
    await jobs.keep({ ...LISTING, sourceId: 'c', title: 'Bosun' });
    // Seen again after the moment, the first is still kept before it.
    await jobs.keep({ ...LISTING, sourceId: 'a', title: 'Deck Hand' });

    expect((await jobs.keptSince(1_000)).map(({ title }) => title)).toEqual(['Bosun', 'Mate']);
    expect(await jobs.keptSince(3_000)).toEqual([]);
  });
});
