import { Dexie } from 'dexie';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { LIST_AS_LEFT } from '../../job-board/list-as-left';
import { Job } from '../../jobs/job';
import { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { sayPressed } from '../router';
import { type ListAsLeft, listAsLeft } from './as-left';
import type { FitInUse, PostingsOf } from './fit-scores';
import { type FeedServices, JobsPage } from './JobsPage';
import { jobsReader, type ReadJobs } from './read-jobs';

/* The Jobs page opened with its list as it was left, while the jobs there are now are read. */

let db: AppDb;
let root: Root | undefined;
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
});
const close = () => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
};
afterEach(async () => {
  close();
  location.hash = '';
  db.close();
  await Dexie.delete(db.name);
});

const job = (title: string, createdAt: number): Job =>
  Job.parse({
    ...{ id: title, createdAt, updatedAt: createdAt, source: 'remote-ok', sourceId: title },
    ...{ title, company: 'Harbour Ferries', place: 'Ystad' },
    listing: `https://example.com/${title}`,
  });
/** A page of them, each posted before the others here and none that fits as well. */
const MANY = Array.from({ length: 25 }, (_, at) => job(`Pilot ${String(at)}`, 1000 + at));
const [PILOT, DIVER, COOK] = [job('Pilot', 300), job('Diver', 200), job('Cook', 400)];

/** A fit against a profile, by each posting's one line. */
const fitBy = (scores: Record<string, number>) => {
  const fit: FitInUse = {
    of: ({ title }) => ({
      ...{ score: scores[title.join(' ')] ?? 0, words: [], gaps: [] },
      fits: [{ kind: 'terms', terms: ['Tidal charts'] }],
    }),
    against: { profile: PROFILE, now: new Date() },
  };
  return { fitAgainst: () => Promise.resolve(fit), postings: POSTINGS };
};
const PROFILE = Profile.parse({
  ...{ id: 'one', createdAt: 0, updatedAt: 0, name: 'Pilotage', headline: 'Harbour Pilot' },
});
const POSTINGS = (ids: readonly string[]) =>
  Promise.resolve(
    ids.map((jobId) => ({
      ...{ jobId, from: `remote-ok|${jobId}`, stamp: '0'.repeat(64) },
      parts: [{ headings: ['What you bring'], lines: ['Tidal charts'] }],
    })),
  );

interface Opened extends Partial<FeedServices> {
  jobs?: readonly Job[];
  /** Waits for this before the jobs there are now are read. */
  until?: Promise<unknown>;
  /** How many the feed has kept since they last looked. */
  kept?: number;
  seenAt?: () => Promise<number>;
}

const kept = (): ListAsLeft =>
  listAsLeft({
    ...{ db, places: () => Promise.resolve([]), theirs: () => Promise.resolve([]) },
    version: '1.2.0',
  });

function open({
  jobs = [PILOT, DIVER],
  until,
  kept: count = 0,
  postings = (ids) => Promise.resolve(ids.map(() => undefined)),
  ...more
}: Opened = {}) {
  close();
  const read: ReadJobs = jobsReader({
    jobs: async () => {
      await until;
      return [...jobs].sort((one, other) => other.createdAt - one.createdAt);
    },
    postings,
  });
  const quiet = { subscribe: () => () => undefined };
  const seen = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(
    createElement(JobsPage, {
      ...{ read, asLeft: kept(), seenAt: () => Promise.resolve(0) },
      fresh: { ...quiet, count: () => count, seen },
      lookUp: (each) => Promise.resolve(each),
      queued: { ...quiet, value: () => NO_QUEUE },
      queueing: {
        add: () => Promise.reject(new Error()),
        takeOut: () => Promise.reject(new Error()),
      },
      searches: {
        saved: { ...quiet, value: () => NONE_SAVED },
        ...{ save: vi.fn(), remove: vi.fn(), restore: vi.fn() },
      },
      fitAgainst: () => Promise.resolve(undefined),
      postings,
      resumeVisit: 'https://setup.example/#/resume',
      ...more,
    }),
  );
  return { seen };
}
const NO_QUEUE = new Map<string, never>();
const NONE_SAVED: readonly [] = [];

const titles = () =>
  [...document.querySelectorAll('ol[aria-label="Jobs"] li p:first-child a')].map(
    (title) => title.textContent,
  );
const leftNow = async () => db.board.get(LIST_AS_LEFT);
/** Opens the page, and waits for its list to be kept. */
async function openAndLeave(how?: Opened) {
  open(how);
  await expect.poll(leftNow, { timeout: 3_000 }).toBeDefined();
}

describe('the list as it was left', () => {
  it('is there as the page opens, and what there is now takes its place', async () => {
    await openAndLeave();
    const reading = Promise.withResolvers<undefined>();
    const { seen } = open({
      ...{ jobs: [PILOT, COOK], until: reading.promise, kept: 1 },
      seenAt: () => Promise.resolve(350),
    });
    await expect.poll(titles).toEqual(['Pilot', 'Diver']);
    await expect.element(page.getByText('2 jobs', { exact: true })).toBeVisible();
    // Nothing's new, or seen, until what there is now has been read.
    expect(page.getByText('New', { exact: true }).elements()).toEqual([]);
    expect(seen).not.toHaveBeenCalled();
    reading.resolve(undefined);
    await expect.poll(titles).toEqual(['Cook', 'Pilot']);
    expect(seen).toHaveBeenCalledOnce();
    await expect.element(page.getByText('New', { exact: true })).toBeVisible();
  });

  it('is read once where “Jobs” is pressed before what there is now has come', async () => {
    await openAndLeave({ seenAt: () => Promise.resolve(50) });
    const reading = Promise.withResolvers<undefined>();
    const { seen } = open({
      ...{ jobs: [PILOT, DIVER, COOK], until: reading.promise, kept: 1 },
      seenAt: () => Promise.resolve(350),
    });
    await expect.poll(titles).toEqual(['Pilot', 'Diver']);
    sayPressed('jobs');
    reading.resolve(undefined);
    await expect.poll(titles).toEqual(['Cook', 'Pilot', 'Diver']);
    await new Promise((done) => setTimeout(done, 200));
    expect(seen).toHaveBeenCalledOnce();
    // New since the last visit, not the one before.
    await expect.element(page.getByText('New', { exact: true })).toHaveLength(1);
  });

  it('is in the order it was in, with why the best of it fits, and stays so', async () => {
    const scored = fitBy({ pilot: 82, diver: 91, cook: 95 });
    await openAndLeave(scored);
    const reading = Promise.withResolvers<undefined>();
    const posting = Promise.withResolvers<undefined>();
    const postings: PostingsOf = async (ids) => {
      await posting.promise;
      return POSTINGS(ids);
    };
    open({ ...scored, postings, jobs: [PILOT, DIVER, COOK], until: reading.promise });
    await expect.poll(titles).toEqual(['Diver', 'Pilot']);
    await expect.element(page.getByText('2 fit you well.')).toBeVisible();
    await expect.element(page.getByText(/Tidal charts/)).toBeVisible();
    // It stays while the fits of the ones there are now are worked out.
    reading.resolve(undefined);
    await new Promise((done) => setTimeout(done, 300));
    expect(titles()).toEqual(['Diver', 'Pilot']);
    posting.resolve(undefined);
    await expect.poll(titles).toEqual(['Cook', 'Diver', 'Pilot']);
  });

  it.each([
    ['one of them fits well now', { pilot: 10, diver: 20 }, { diver: 95 }, ['Diver', 'Pilot']],
    ['none fits well any more', { pilot: 82, diver: 91 }, {}, ['Pilot', 'Diver']],
  ])(
    'has the order settled by the jobs there are now, where %s',
    async (_, before, scores, then) => {
      await openAndLeave(fitBy(before));
      const posting = Promise.withResolvers<undefined>();
      const postings: PostingsOf = async (ids) => {
        await posting.promise;
        return POSTINGS(ids);
      };
      const reading = Promise.withResolvers<undefined>();
      const jobs = [PILOT, DIVER, COOK];
      open({ ...fitBy(scores), jobs, postings, until: reading.promise });
      const asLeft = then.toReversed();
      await expect.poll(titles).toEqual(asLeft);
      const seen = new Set<string>();
      const watch = new MutationObserver(() => seen.add(titles().join()));
      watch.observe(document.body, { subtree: true, childList: true, characterData: true });
      // Not in the order it was in, with the new one first, while the fits are worked out.
      reading.resolve(undefined);
      await new Promise((done) => setTimeout(done, 300));
      expect(titles()).toEqual(asLeft);
      posting.resolve(undefined);
      const all = then[0] === 'Diver' ? ['Diver', 'Cook', 'Pilot'] : ['Cook', ...then];
      await expect.poll(titles).toEqual(all);
      watch.disconnect();
      seen.delete(asLeft.join());
      expect([...seen]).toEqual([all.join()]);
    },
  );

  it.each([
    ['a search', '#/jobs?role=harbour+ferries', [COOK, PILOT, DIVER], ['Diver', 'Cook', 'Pilot']],
    ['another page', '#/jobs?page=2', [...MANY, PILOT, DIVER], ['Pilot 0', 'Pilot']],
  ])('gives %s no order of its own', async (_, hash, jobs, then) => {
    await openAndLeave(fitBy({ pilot: 10, diver: 20 }));
    const posting = Promise.withResolvers<undefined>();
    const postings: PostingsOf = async (ids) => {
      await posting.promise;
      return POSTINGS(ids);
    };
    location.hash = hash;
    const reading = Promise.withResolvers<undefined>();
    const read = vi.fn(kept().read);
    const asLeft = { ...kept(), read };
    open({ ...fitBy({ diver: 95 }), jobs, postings, asLeft, until: reading.promise });
    const seen = new Set<string>();
    const watch = new MutationObserver(() => seen.add(titles().join()));
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    // What was left is there first.
    await expect.poll(() => read.mock.settledResults[0]?.type).toBe('fulfilled');
    await new Promise((done) => setTimeout(done, 200));
    reading.resolve(undefined);
    await new Promise((done) => setTimeout(done, 300));
    posting.resolve(undefined);
    await expect.poll(titles).toEqual(then);
    watch.disconnect();
    expect([...seen].filter(Boolean)).toEqual([then.join()]);
  });

  it('is let go of where their places have no jobs now, for the newest elsewhere', async () => {
    const scored = fitBy({ pilot: 82, diver: 91 });
    await openAndLeave(scored);
    const reading = Promise.withResolvers<undefined>();
    const read: ReadJobs = async (as) => {
      await reading.promise;
      const jobs = await jobsReader({
        jobs: () => Promise.resolve([COOK, PILOT, DIVER]),
        postings: POSTINGS,
      })(as);
      const all = await jobs.all();
      return Object.assign(jobs, {
        all: () => Promise.resolve({ ...all, count: 0, tally: undefined }),
      });
    };
    open({ ...scored, read });
    await expect.poll(titles).toEqual(['Diver', 'Pilot']);
    reading.resolve(undefined);
    location.hash = '#/jobs?where=ystad';
    await expect.poll(titles).toEqual(['Cook', 'Pilot', 'Diver']);
  });

  it('is of no order but the one the page would open in next', async () => {
    const keep = vi.fn(kept().keep);
    const jobs = [PILOT, DIVER];
    let hear: () => void = vi.fn();
    let count = 0;
    open({
      ...{ jobs, asLeft: { ...kept(), keep }, ...fitBy({ cook: 95 }) },
      fresh: {
        subscribe: (listener) => {
          hear = listener;
          return () => undefined;
        },
        ...{ count: () => count, seen: vi.fn() },
      },
    });
    await expect.poll(() => keep.mock.lastCall?.[1].order).toBe('newest');
    keep.mockClear();
    jobs.push(COOK);
    count = 1;
    hear();
    sayPressed('jobs');
    // The list stays the newest first for this visit, and the next opens best fit first.
    await expect.element(page.getByText('1 fits you well.')).toBeVisible();
    await new Promise((done) => setTimeout(done, 900));
    expect(titles()).toEqual(['Cook', 'Pilot', 'Diver']);
    expect(keep).not.toHaveBeenCalled();
  });

  it('has a search wait for the jobs there are now', async () => {
    await openAndLeave();
    const reading = Promise.withResolvers<undefined>();
    open({ jobs: [PILOT, COOK], until: reading.promise });
    await expect.poll(titles).toEqual(['Pilot', 'Diver']);
    await userEvent.fill(page.getByRole('textbox', { name: 'Role or company' }), 'cook');
    // The ones before stay till it's answered.
    await new Promise((done) => setTimeout(done, 200));
    expect(titles()).toEqual(['Pilot', 'Diver']);
    reading.resolve(undefined);
    await expect.poll(titles).toEqual(['Cook']);
  });

  it('shows a job of it that’s open, and one that isn’t in it once it’s read', async () => {
    await page.viewport(1500, 900);
    try {
      await openAndLeave();
      const reading = Promise.withResolvers<undefined>();
      location.hash = '#/jobs/Diver';
      open({ until: reading.promise });
      await expect.element(page.getByRole('heading', { name: 'Diver' })).toBeVisible();
      location.hash = '#/jobs/Cook';
      open({ jobs: [PILOT, COOK], until: reading.promise });
      await new Promise((done) => setTimeout(done, 200));
      expect(titles()).toEqual([]);
      reading.resolve(undefined);
      await expect.element(page.getByRole('heading', { name: 'Cook' })).toBeVisible();
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('never takes the place of what there is now, where that’s first', async () => {
    await openAndLeave();
    const reading = Promise.withResolvers<undefined>();
    const slow: ListAsLeft = {
      ...kept(),
      read: async (...with_) => {
        await reading.promise;
        return kept().read(...with_);
      },
    };
    open({ jobs: [COOK], asLeft: slow });
    await expect.poll(titles).toEqual(['Cook']);
    reading.resolve(undefined);
    await new Promise((done) => setTimeout(done, 200));
    expect(titles()).toEqual(['Cook']);
  });

  it('says so where the jobs there are now can’t be read', async () => {
    await openAndLeave();
    open({ read: () => Promise.reject(new Error('No jobs')) });
    await expect.element(page.getByText(/E\d{3}/)).toBeVisible();
    expect(titles()).toEqual([]);
  });

  it.each([
    ['of a search', '#/jobs?role=diver'],
    ['in an order they chose', '#/jobs?order=newest'],
    ['of another page', '#/jobs?page=2'],
  ])('isn’t kept %s', async (_, hash) => {
    location.hash = hash;
    const jobs = [...MANY, DIVER];
    open({ jobs, ...fitBy({ pilot: 82, diver: 71 }) });
    await expect.poll(titles).not.toEqual([]);
    await new Promise((done) => setTimeout(done, 900));
    expect(await leftNow()).toBeUndefined();
  });

  it.each([
    ['with a profile', fitBy({ pilot: 82, diver: 91, cook: 95 }), 'fit', ['Diver', 'Pilot']],
    ['with none', {}, 'newest', ['Pilot', 'Diver']],
  ] as const)(
    'is kept as the page would open, whatever changes, %s',
    async (_, by, inOrder, two) => {
      const keep = vi.fn(kept().keep);
      const asLeft = { ...kept(), keep };
      const jobs = [PILOT, DIVER];
      let hear: () => void = vi.fn();
      let count = 0;
      open({
        ...{ jobs, asLeft, ...by },
        fresh: {
          subscribe: (listener) => {
            hear = listener;
            return () => undefined;
          },
          ...{ count: () => count, seen: vi.fn() },
        },
      });
      await expect.poll(titles).toEqual(two);
      await expect.poll(() => keep.mock.calls.length).toBeGreaterThan(0);
      jobs.push(COOK);
      count = 1;
      hear();
      sayPressed('jobs');
      await expect.poll(titles).toEqual(['Cook', ...two]);
      await expect.poll(() => keep.mock.lastCall?.[1].all.count).toBe(3);
      await new Promise((done) => setTimeout(done, 700));
      for (const [, { all, page, order }] of keep.mock.calls) {
        expect(page.found).toBe(all.count);
        expect(order).toBe(inOrder);
      }
      // It isn't kept again as what was left, nor with nothing in it.
      keep.mockClear();
      const reading = Promise.withResolvers<undefined>();
      open({ asLeft, jobs: [], until: reading.promise, ...by });
      await expect.poll(titles).toEqual(['Cook', ...two]);
      await new Promise((done) => setTimeout(done, 900));
      reading.resolve(undefined);
      await expect.element(page.getByText('no jobs yet.')).toBeVisible();
      await new Promise((done) => setTimeout(done, 900));
      expect(keep).not.toHaveBeenCalled();
    },
  );

  it('is let go of once there’s another list', async () => {
    const scored = fitBy({ pilot: 82, diver: 91 });
    await openAndLeave(scored);
    const postings: PostingsOf = () => new Promise(() => undefined);
    const reading = Promise.withResolvers<undefined>();
    open({ ...scored, postings, until: reading.promise });
    await expect.poll(titles).toEqual(['Diver', 'Pilot']);
    reading.resolve(undefined);
    location.hash = '#/jobs?order=newest';
    await expect.poll(titles).toEqual(['Pilot', 'Diver']);
    // Best fit first again, with no fits yet to go by.
    location.hash = '#/jobs?order=fit';
    await expect.poll(titles).toEqual([]);
  });

  it('isn’t kept while some of it is to come', async () => {
    for (const lacks of [{ coming: ['NO'] }, { lacksFits: true, hasFits: true }]) {
      const read: ReadJobs = async (as) => {
        const jobs = await jobsReader({ jobs: () => Promise.resolve([PILOT]), postings: POSTINGS })(
          as,
        );
        Object.assign(jobs.read, lacks);
        return jobs;
      };
      open({ read });
      await expect.poll(titles).toEqual(['Pilot']);
      await new Promise((done) => setTimeout(done, 900));
      expect(await leftNow(), JSON.stringify(lacks)).toBeUndefined();
    }
    // Nor before it's known how many fit well, which the head says.
    open({ ...fitBy({ pilot: 82 }), postings: () => new Promise(() => undefined) });
    await new Promise((done) => setTimeout(done, 1200));
    expect(await leftNow()).toBeUndefined();
  });
});
