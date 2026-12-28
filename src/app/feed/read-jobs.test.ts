import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { listsOver } from '../../job-board/job-list';
import { openTable, tableOf } from '../../job-board/table';
import { Job } from '../../jobs/job';
import { type LogLevel, setLogSink } from '../../lib/logger';
import type { FitInUse } from './fit-scores';
import { type EveryJob, feedAlone } from './job-board';
import { jobsReader, type ReadBoard } from './read-jobs';

/* Every job read for the Jobs page: the feed's with the board's, in the look they're read in. */

let logged: [LogLevel, string][];
beforeEach(() => {
  logged = [];
  onTestFinished(setLogSink((level, message) => logged.push([level, message])));
});

const job = (id: number, over: Partial<Job> = {}): Job =>
  Job.parse({
    ...{ id: `j${String(id)}`, createdAt: 1_000 - id, updatedAt: 0 },
    ...{ source: 'remote-ok', sourceId: String(id), title: `Harbour Pilot ${String(id)}` },
    ...{ company: 'Harbour Ferries', place: 'Ystad', listing: 'https://example.com/pilot' },
    ...over,
  });
const NEVER = { files: 0, startupJobs: 0 };
const NONE = openTable(tableOf([]));
/** A board with these jobs of its own, written at a moment, and seen before at another. */
const boardOf =
  (its: readonly Job[], at = 7, seen = 5, more: Partial<EveryJob> = {}): ReadBoard =>
  (kept) =>
    Promise.resolve({
      every: {
        ...{ ...feedAlone([...kept, ...its]), places: ['SE'], newest: kept[0]?.createdAt },
        ...{ at: { ...NEVER, files: at }, seenAt: { ...NEVER, files: seen }, ...more },
      },
      over: { table: NONE, lists: listsOver(NONE), isWhole: true },
      newBeside: (listed) => Promise.resolve(listed.length),
    });

/** Scores each job by what its posting says, and counts how often it's asked to. */
function fitting() {
  const asked: string[] = [];
  const fit: FitInUse = {
    of: (asks) => {
      asked.push(asks.title.join(' '));
      return { score: 80, words: [], fits: [], gaps: [] };
    },
  };
  return { fit, asked };
}
const postings = (ids: readonly string[]) =>
  Promise.resolve(
    ids.map((jobId) => ({
      ...{ jobId, from: `remote-ok|${jobId}`, stamp: '0'.repeat(64) },
      parts: [{ headings: ['What you bring'], lines: ['Tidal charts'] }],
    })),
  );
const newest = { search: {}, order: 'newest', page: 1, size: 9, sent: new Set<string>() } as const;
const best = { ...newest, order: 'fit' } as const;
const WANTED = new AbortController().signal;

describe('every job there is', () => {
  it('is the feed’s and the board’s, with what’s known of them', async () => {
    const read = jobsReader({
      ...{ jobs: () => Promise.resolve([job(1), job(2)]), board: boardOf([job(3)]), postings },
    });
    const here = await read({ since: 998 });
    expect((await here.all()).count).toBe(3);
    expect(here.read).toMatchObject({
      ...{ places: ['SE'], newest: 999, at: { files: 7, startupJobs: 0 } },
      look: { feed: 998, files: 5, startupJobs: 0 },
    });
    expect(Date.now() - here.read.readAt).toBeLessThan(1_000);
    const { rows = [] } = await here.page(newest);
    expect(rows.map((row) => row.isNew)).toEqual([true, false, false]);
    expect(await here.newBeside()).toBe(3);
  });

  it('is the feed’s alone where there’s no board, or it can’t be read', async () => {
    const kept = [job(1, { id: 'board|lever|harbour/1' }), job(2), job(3)];
    const jobs = () => Promise.resolve(kept);
    const board = () => Promise.reject(new Error('Database closed.'));
    const unread = jobsReader({ jobs, board, postings });
    for (const reader of [jobsReader({ jobs, postings }), unread]) {
      const here = await reader({ since: 0 });
      expect((await here.all()).count).toBe(3);
      // The newest the feed found, which one kept from the board isn't.
      expect(here.read).toMatchObject({ places: [], coming: [], newest: 998 });
    }
    expect(logged).toEqual([['warn', 'Jobs: the job board couldn’t be read']]);
    expect(
      (await jobsReader({ jobs: () => Promise.resolve([]), postings })({ since: 9 })).read,
    ).toMatchObject({ newest: undefined, look: { feed: 9, ...NEVER } });
  });

  it('goes on in the same look with the ones that take the place of those before', async () => {
    let kept = [job(5), job(6)];
    let board = boardOf([], 7, 5);
    const read = jobsReader({
      ...{ jobs: () => Promise.resolve(kept), postings },
      board: (...its) => board(...its),
    });
    const { fit, asked } = fitting();
    const before = await read({ since: 994, fit });
    await before.workOut(WANTED);
    expect(asked).toHaveLength(2);

    kept = [job(1), ...kept];
    board = boardOf([], 9, 7);
    const here = await read({ since: 996, fit, before: () => before });
    // Since the look they were all read in, not since these were.
    expect(here.read.look).toEqual({ feed: 994, files: 5, startupJobs: 0 });
    expect(here.read.at.files).toBe(9);
    // Best fit first it goes on without the new one until that's worked out, which only it is.
    expect((await here.page(best)).rows).toHaveLength(2);
    await here.workOut(WANTED);
    expect((await here.page(best)).rows).toHaveLength(3);
    expect(asked).toHaveLength(3);
    // Another look has fits of its own.
    await (await read({ since: 0, fit: { ...fit } })).workOut(WANTED);
    expect(asked).toHaveLength(6);
  });

  it('waits for the fits the board hasn’t here yet, until they’ve been asked for', async () => {
    const read = jobsReader({
      ...{ jobs: () => Promise.resolve([job(1)]), postings },
      board: boardOf([], 7, 5, { lacksFits: true }),
    });
    const { fit } = fitting();
    const waiting = await read({ since: 0, fit });
    await waiting.workOut(WANTED);
    expect((await waiting.page(best)).rows).toBeUndefined();
    const here = await read({ since: 0, fit, before: () => waiting, lastly: true });
    await here.workOut(WANTED);
    expect((await here.page(best)).rows?.map(({ score }) => score)).toEqual([80]);
  });

  it('has no order by fit to go on with where the ones before had none', async () => {
    let kept: Job[] = [];
    const read = jobsReader({ jobs: () => Promise.resolve(kept), postings });
    const { fit } = fitting();
    const before = await read({ since: 0, fit });
    kept = [job(1)];
    const here = await read({ since: 0, fit, before: () => before });
    // Not the empty page, but that these have no order yet.
    expect((await here.page(best)).rows).toBeUndefined();
  });
});
