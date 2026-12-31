import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { BoardJob, EmployerJobs } from '../../job-board/job';
import { listsOver } from '../../job-board/job-list';
import { openTable, tableOf } from '../../job-board/table';
import { fitter } from '../../jobs/fit/fit';
import { Job } from '../../jobs/job';
import { Profile } from '../../profiles/profile';
import { type AskedJobs, JobsHere } from './asked-jobs';
import type { FitInUse } from './fit-scores';
import { feedAlone } from './job-board';
import { answerJobs, jobsOver } from './jobs-over-port';
import { jobsReader, type ReadBoard, type ReadJobs } from './read-jobs';

/* The jobs asked of in another thread, over a channel that copies what's sent as one does. */

const job = (id: number, over: Partial<Job> = {}): Job =>
  Job.parse({
    ...{ id: `j${String(id)}`, createdAt: 1_000 - id, updatedAt: 0 },
    ...{ source: 'remote-ok', sourceId: String(id), title: `Harbour Pilot ${String(id)}` },
    ...{ company: 'Harbour Ferries', place: 'Ystad', listing: 'https://example.com/pilot' },
    ...over,
  });
const onBoard = (id: string): BoardJob => ({
  ...{ job: id, title: `Purser ${id}`, places: ['Ystad'], countries: ['SE'], regions: [] },
  ...{ remote: false, foundAt: 9 },
});
const HELD: EmployerJobs[] = [
  {
    employer: { board: 'lever', name: 'kelpline', company: 'Kelpline' },
    jobs: [onBoard('1'), { ...onBoard('2'), title: 'Purser 1', places: ['Kiel'] }],
  },
];
const TABLE = openTable(tableOf(HELD));
const board: ReadBoard = (kept) =>
  Promise.resolve({
    every: { ...feedAlone(kept), places: ['SE'], here: 2, theirs: ['SE'] },
    over: { table: TABLE, lists: listsOver(TABLE), isWhole: true },
  });

const profile = Profile.parse({
  ...{ id: 'p', createdAt: 0, updatedAt: 0, name: 'Pilotage', headline: 'Harbour Pilot' },
  skills: [{ id: 's', name: 'Tidal charts' }],
});
const against = { profile, now: new Date('2027-03-02') };
const fitNow = (): FitInUse => ({ of: fitter(against) ?? (() => undefined), against });
const WANTED = new AbortController().signal;
const asked = { search: {}, order: 'newest', page: 1, size: 9, sent: new Set(['j2']) } as const;

/** The jobs read here, and each posting read for a fit. */
function reading() {
  const read: string[][] = [];
  const here = jobsReader({
    ...{ jobs: () => Promise.resolve([job(1), job(2), job(3)]), board },
    postings: (ids) => {
      read.push([...ids]);
      return Promise.resolve(
        ids.map((jobId) => ({
          ...{ jobId, from: `remote-ok|${jobId}`, stamp: '0'.repeat(64) },
          parts: [{ headings: ['What you bring'], lines: ['Tidal charts'] }],
        })),
      );
    },
  });
  return { here, read };
}

/** Has `read` answered over there, and gives what reads from here, with a way to break it. */
function apart(read: ReadJobs) {
  const starts: { break: (error: unknown) => void }[] = [];
  const reads = jobsOver((broke) => {
    const { port1, port2 } = new MessageChannel();
    onTestFinished(() => {
      port1.close();
    });
    answerJobs(port2, read);
    starts.push({ break: broke });
    return port1;
  });
  return { reads, starts };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('jobs in another thread', () => {
  it('answer all that’s asked of them as they would here', async () => {
    const { here, read } = reading();
    const [fit, one] = [fitNow(), await here({ since: 998 })];
    const { reads } = apart(here);
    const other = await reads({ since: 998 });
    expect(other.read).toEqual({ ...one.read, readAt: other.read.readAt });
    const answers = async (jobs: AskedJobs) => ({
      all: await jobs.all(),
      page: await jobs.page(asked),
      at: [await jobs.jobAt('j2'), await jobs.jobAt('none')],
      company: await jobs.atCompanyOf(job(1), 1),
      others: await jobs.othersOf('board|lever|kelpline/1'),
    });
    expect(await answers(other)).toEqual(await answers(one));
    expect((await answers(other)).others).toEqual({ count: 1, places: 1, inAll: 2 });
    expect((await other.page(asked)).rows).toHaveLength(4);
    const ready = vi.spyOn(JobsHere.prototype, 'ready');
    onTestFinished(() => {
      ready.mockRestore();
    });
    await other.ready('where');
    expect(ready.mock.calls).toEqual([['where']]);

    // With a profile to measure against, too.
    const fitted = await reads({ since: 998, fit });
    await fitted.workOut(WANTED);
    const { rows = [], best } = await fitted.page({ ...asked, order: 'fit' });
    expect(rows.map(({ score }) => score !== undefined)).toContain(true);
    expect(best).toBe('j1');
    expect(read.flat().sort()).toEqual(['j1', 'j2', 'j3']);
  });

  it('say when they’d answer otherwise, and are asked again', async () => {
    const { reads } = apart(reading().here);
    const jobs = await reads({ since: 0, fit: fitNow() });
    const told = vi.fn();
    const leave = jobs.subscribe(told);
    expect([jobs.version(), jobs.hasOrder()]).toEqual([0, false]);
    await jobs.workOut(WANTED);
    expect(told).toHaveBeenCalledOnce();
    expect([jobs.version(), jobs.hasOrder()]).toEqual([1, true]);

    leave();
    await jobs.become('j1', job(1, { title: 'Deckhand' }));
    expect(told).toHaveBeenCalledOnce();
    expect(jobs.version()).toBe(2);
    expect((await jobs.jobAt('j1'))?.job.title).toBe('Deckhand');
  });

  it('take the place of the ones shown once they’re read, in the same look', async () => {
    const { here } = reading();
    const lasts: (string | undefined)[] = [];
    const { promise, resolve: go } = Promise.withResolvers<undefined>();
    let isHeld = false;
    const { reads } = apart(async (as) => {
      if (isHeld) await promise;
      const last = await as.before?.();
      lasts.push(last && `${String(last.read.look.feed)} ${String(last.hasOrder())}`);
      return here({ ...as, before: () => last });
    });
    const fit = fitNow();
    const [first, second] = [await reads({ since: 5, fit }), await reads({ since: 6, fit })];
    await second.workOut(WANTED);

    let shown = first;
    isHeld = true;
    const next = reads({ since: 7, fit, before: () => shown });
    // Others are shown while they're read.
    shown = second;
    go(undefined);
    expect((await next).read.look.feed).toBe(6);
    expect((await next).hasOrder()).toBe(true);
    expect(lasts).toEqual([undefined, undefined, '6 true']);
  });

  it('take the place of ones it takes a while to say, and fail where that can’t be said', async () => {
    const { reads } = apart(reading().here);
    const first = await reads({ since: 5 });
    const next = await reads({ since: 6, before: () => Promise.resolve(first) });
    expect(next.read.look.feed).toBe(5);
    const before = () => {
      throw new Error('The page has gone.');
    };
    await expect(reads({ since: 7, before })).rejects.toThrow('The page has gone.');
    expect((await next.all()).count).toBe(5);
  });

  it('keep the scores for a look, and measure by the same for as long as it is', async () => {
    const { here, read } = reading();
    const fits: (FitInUse | undefined)[] = [];
    const { reads } = apart((as) => {
      fits.push(as.fit);
      return here(as);
    });
    const [fit, sent] = [fitNow(), { since: 0 }];
    for (const each of [fit, fit, fitNow()]) {
      await (await reads({ ...sent, fit: each })).workOut(WANTED);
    }
    expect(read).toHaveLength(2);
    const [first, second, third] = fits;
    expect(second).toBe(first);
    expect(third).not.toBe(first);
    expect(third?.against).toBe(first?.against);
    expect(third?.of).toBe(first?.of);

    const other = { ...against, profile: { ...profile, headline: 'Night Cook' } };
    await reads({ ...sent, fit: { of: fit.of, against: other } });
    expect(fits.at(-1)?.against).toEqual(other);
    // One that says nothing of what it's against can't be measured there.
    await reads({ ...sent, fit: { of: fit.of } });
    await reads(sent);
    expect(fits.slice(-2)).toEqual([undefined, undefined]);
  });

  it('stop being worked out once they’re no longer wanted', async () => {
    const { here } = reading();
    const stopped = vi.fn();
    const { reads } = apart(async (as) => {
      const jobs = await here(as);
      jobs.workOut = (gone) =>
        new Promise((resolve) => {
          gone.addEventListener('abort', () => {
            stopped();
            resolve();
          });
        });
      return jobs;
    });
    const jobs = await reads({ since: 0 });
    const [gone, other] = [new AbortController(), new AbortController()];
    const working = jobs.workOut(gone.signal);
    void jobs.workOut(other.signal);
    await jobs.all();
    gone.abort();
    await working;
    expect(stopped).toHaveBeenCalledOnce();
    // Nor begun where they weren't by the time it's asked for.
    await jobs.workOut(gone.signal);
    expect(stopped).toHaveBeenCalledOnce();
  });

  it('fail what can’t be answered, and go on with the rest', async () => {
    const { here } = reading();
    let isBroken = true;
    const { reads } = apart((as) =>
      isBroken ? Promise.reject(new Error('The database is closed.')) : here(as),
    );
    await expect(reads({ since: 0 })).rejects.toThrow('The database is closed.');
    isBroken = false;
    const jobs = await reads({ since: 0 });
    // It can't be sent over, as it can't be copied.
    const odd = { ...job(1), title: () => 'Purser' } as unknown as Job;
    await expect(jobs.become('j1', odd)).rejects.toThrow(/could not be cloned/);
    expect((await jobs.all()).count).toBe(5);
  });

  it('fail whatever’s asked once the thread has broken, and are read in another', async () => {
    const { here } = reading();
    let holds: Promise<void> | undefined;
    const { reads, starts } = apart(async (as) => {
      await holds;
      return here(as);
    });
    const jobs = await reads({ since: 0 });
    holds = new Promise(() => undefined);
    const waiting = reads({ since: 0 });
    starts[0]?.break(new Error('No memory left.'));
    await expect(waiting).rejects.toThrow('No memory left.');
    await expect(jobs.all()).rejects.toThrow('No memory left.');

    holds = undefined;
    // Its own numbers mean nothing there, so they're a look of their own.
    const next = await reads({ since: 3, before: () => jobs });
    expect(starts).toHaveLength(2);
    expect(next.read.look.feed).toBe(3);
    expect((await next.all()).count).toBe(5);

    // One can break again, though another has taken its place.
    starts[0]?.break(new Error('Nor any now.'));
    await expect(jobs.all()).rejects.toThrow('No memory left.');
    expect((await reads({ since: 4, before: () => next })).read.look.feed).toBe(3);
    expect(starts).toHaveLength(2);
  });

  it('are let go of there once the page has let go of them', async () => {
    const letGo: (() => void)[] = [];
    vi.stubGlobal(
      'FinalizationRegistry',
      class {
        constructor(private readonly gone: (id: unknown) => void) {}
        register(_: object, id: unknown) {
          letGo.push(() => {
            this.gone(id);
          });
        }
      },
    );
    const { here } = reading();
    const left = vi.fn();
    const { reads } = apart(async (as) => {
      const jobs = await here(as);
      return Object.assign(jobs, { subscribe: () => left });
    });
    const [first, second] = [await reads({ since: 0 }), await reads({ since: 0 })];
    letGo[0]?.();
    await expect(first.all()).rejects.toThrow('These jobs aren’t here any more.');
    expect(left).toHaveBeenCalledOnce();
    expect((await second.all()).count).toBe(5);
  });
});
