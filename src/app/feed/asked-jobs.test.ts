import { describe, expect, it, vi } from 'vitest';
import { type JobList, listsOver, type PageAsked } from '../../job-board/job-list';
import type { ListedJob } from '../../job-board/listed';
import { openTable, tableOf } from '../../job-board/table';
import { Job, type JobInput } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { JobsHere, type TableHere } from './asked-jobs';
import { FitScores } from './fit-scores';
import { feedAlone, type EveryJob } from './job-board';

/* What the Jobs page asks of the jobs read into it, over stand-in postings and a stand-in fit. */

const job = (id: number, over: Partial<JobInput> & { id?: string; createdAt?: number } = {}): Job =>
  Job.parse({
    ...{ id: `j${String(id)}`, createdAt: 1_000 - id, updatedAt: 0 },
    ...{ source: 'remote-ok', sourceId: String(id), title: `Harbour Pilot ${String(id)}` },
    ...{ company: 'Harbour Ferries', place: 'Ystad', listing: 'https://example.com/pilot' },
    ...over,
  });
const jobs = (...ids: number[]) => ids.map((id) => job(id));
const every = (listed: ListedJob[], more: Partial<EveryJob> = {}): EveryJob => ({
  ...feedAlone(listed),
  ...more,
});

/**
 * Each job's fit, by its number: ten times that. Its posting is read at the test's word (`come`)
 * where it's one to `hold`.
 */
function fitting(hold: readonly string[] = []) {
  const read: string[][] = [];
  const held: (() => void)[] = [];
  const postingOf = (id: string): KeptPosting => ({
    ...{ jobId: id, from: `remote-ok|${id}`, stamp: '0'.repeat(64) },
    parts: [
      {
        headings: ['What you bring'],
        lines: [`Sails ${id}`, ...(/^j[28]$/.test(id) ? ['Fluent Danish is required.'] : [])],
      },
    ],
  });
  const scores = new FitScores(
    (asks) => {
      const of = Number(/sails j(\d+)/i.exec(JSON.stringify(asks))?.[1]) * 10;
      const fits = [{ kind: 'terms' as const, terms: [String(of)] }];
      const gaps =
        of === 80 || of === 20 ? [{ kind: 'language' as const, language: 'Danish' }] : [];
      return { ...{ score: of, words: [], fits, gaps } };
    },
    async (ids) => {
      read.push([...ids]);
      if (ids.some((id) => hold.includes(id))) {
        await new Promise<void>((resolve) => {
          held.push(resolve);
        });
      }
      // One whose id has no number has no posting.
      return ids.map((id) => (/^j\d+$/.test(id) ? postingOf(id) : undefined));
    },
  );
  /** Has the postings waited for come: the first so many of them, or all. */
  const come = (most = held.length) => {
    for (const each of held.splice(0, most)) each();
  };
  return { scores, read, come };
}

const LOOK = { feed: 0, files: 0, startupJobs: 0 };
const READ = { look: LOOK, readAt: 5_000 };
const WANTED = new AbortController().signal;
const asked = (over: Partial<PageAsked> = {}): Omit<PageAsked, 'now'> => ({
  ...{ search: {}, order: 'newest', page: 1, size: 3, sent: new Set() },
  ...over,
});
const idsOf = async (here: JobsHere, over: Partial<PageAsked> = {}) =>
  (await here.page(asked(over))).rows?.map((row) => row.job.id);
const tellings = (here: JobsHere) => {
  const told = vi.fn();
  here.subscribe(told);
  return told;
};

describe('the jobs read into the page', () => {
  it('answer a page of them, what there is among them, and one by its address', async () => {
    const look = { ...LOOK, feed: 997 };
    const { jobs: _, seenAt: __, ...rest } = every(jobs(1));
    const here = new JobsHere(every(jobs(1, 2, 3, 4), { theirs: ['SE'] }), {
      ...{ look, readAt: 5_000 },
    });
    // What's known of them, but them, and when they were read.
    expect(here.read).toStrictEqual({ ...rest, theirs: ['SE'], look, readAt: 5_000 });
    expect(await here.all()).toMatchObject({ count: 4, hasKept: true, boards: 1 });
    expect(await idsOf(here, { page: 2 })).toEqual(['j4']);
    expect(await here.jobAt('j2')).toEqual({ job: job(2), isNew: true });
    expect(await here.jobAt('j9')).toBeUndefined();
    expect(await here.atCompanyOf(job(1), 2)).toEqual({ jobs: jobs(2, 3), count: 3 });
  });

  it('count “Posted” back from when they were read', async () => {
    const DAY = 24 * 60 * 60 * 1_000;
    const readAt = 100 * DAY;
    const some = [job(1, { postedAt: readAt - DAY }), job(2, { postedAt: readAt - 40 * DAY })];
    const here = new JobsHere(every(some), { look: LOOK, readAt });
    expect(await idsOf(here, { search: { posted: 'week' } })).toEqual(['j1']);
  });

  it('have no order by fit until every one is worked out, and say when they do', async () => {
    const { scores, come } = fitting(['j8']);
    const here = new JobsHere(every(jobs(1, 7, 8, 3)), { ...READ, scores });
    const told = tellings(here);
    const working = here.workOut(WANTED);
    expect(await idsOf(here, { order: 'fit' })).toBeUndefined();
    expect((await here.all()).tally).toBeUndefined();
    expect(told).not.toHaveBeenCalled();

    come();
    await working;
    expect(told).toHaveBeenCalledOnce();
    expect(here.version()).toBe(1);
    expect((await here.all()).tally).toEqual({ scored: 4, strong: 2 });
    const page = await here.page(asked({ order: 'fit' }));
    expect(page.rows?.map((row) => [row.job.id, row.score, row.asksFor])).toEqual([
      ...[['j8', 80, 'Danish'] as const, ['j7', 70, undefined], ['j3', 30, undefined]],
    ]);
    // The best of them that hasn't been sent, and why it fits.
    expect([page.best, page.why]).toEqual(['j8', [{ kind: 'terms', terms: ['80'] }]]);
    const next = await here.page(asked({ order: 'fit', sent: new Set(['j8']) }));
    expect([next.best, next.why]).toEqual(['j7', [{ kind: 'terms', terms: ['70'] }]]);
    expect(await here.page(asked())).not.toHaveProperty('why');
  });

  it('have the fits of the page shown worked out first, and give those while the rest come', async () => {
    const { scores, read, come } = fitting(['j1', 'j5']);
    const here = new JobsHere(every(jobs(1, 2, 3, 4, 5)), { ...READ, scores });
    const told = tellings(here);
    const early = scores.ask(jobs(3));
    // They're listed without waiting for their fits.
    const { rows } = await here.page(asked());
    expect(rows).toStrictEqual(jobs(1, 2, 3).map((each) => ({ job: each, isNew: false })));
    const working = here.workOut(WANTED);
    expect(read).toEqual([['j3'], ['j1', 'j2'], ['j4', 'j5']]);
    await early;
    expect(told).not.toHaveBeenCalled();

    come(1);
    await vi.waitFor(() => {
      expect(told).toHaveBeenCalledOnce();
    });
    // They're all in, so there's no more to tell of them as others come, before or after the page
    // has them.
    await scores.ask(jobs(77));
    const { rows: scored } = await here.page(asked());
    expect(scored?.map((row) => [row.score, row.asksFor])).toEqual([
      ...[[10, undefined] as const, [20, 'Danish'] as const, [30, undefined] as const],
    ]);
    await scores.ask(jobs(78));
    expect((await here.all()).tally).toBeUndefined();
    expect(told).toHaveBeenCalledOnce();

    come();
    await working;
    expect(told).toHaveBeenCalledTimes(2);
    expect((await here.all()).tally).toEqual({ scored: 5, strong: 0 });
    expect((await here.page(asked())).rows?.map(({ score }) => score)).toEqual([10, 20, 30]);
  });

  it('know their fits where the last came in before they were worked out', async () => {
    const { scores } = fitting();
    const here = new JobsHere(every(jobs(1, 7)), { ...READ, scores });
    const told = tellings(here);
    await here.page(asked());
    await vi.waitFor(() => {
      expect(scores.readOf('j7')).toBeDefined();
    });
    expect(told).not.toHaveBeenCalled();
    await here.workOut(WANTED);
    expect(told).toHaveBeenCalledOnce();
    expect(await idsOf(here, { order: 'fit' })).toEqual(['j7', 'j1']);
  });

  it('go on best fit first without the new ones, until each of these has its fit', async () => {
    const { scores, come } = fitting(['j9']);
    const before = new JobsHere(every(jobs(2, 5, 7)), { ...READ, scores });
    expect(before.hasOrder()).toBe(false);
    await before.workOut(WANTED);
    expect(before.hasOrder()).toBe(true);
    const newest = job(9, { createdAt: 1_000 });
    const here = new JobsHere(every([newest, ...jobs(2, 4, 5, 7)]), { ...READ, scores }, before);
    // Nor with one of them whose fit's in by itself, as it's looked up.
    await here.become('j4', job(4, { title: 'Purser' }));
    const told = tellings(here);
    const working = here.workOut(WANTED);
    expect(await idsOf(here, { order: 'fit' })).toEqual(['j7', 'j5', 'j2']);
    const shown = await here.page(asked({ order: 'fit' }));
    expect([shown.best, shown.found, shown.rows?.[0]?.score]).toEqual(['j7', 5, 70]);
    expect(await idsOf(here, { order: 'fit', search: { role: 'cook' } })).toEqual([]);
    // Newest first there's nothing to wait for.
    expect(await idsOf(here)).toEqual(['j9', 'j2', 'j4']);
    expect(await here.all()).toMatchObject({ count: 5 });
    expect((await here.all()).tally).toBeUndefined();
    expect(told).not.toHaveBeenCalled();

    come();
    await working;
    expect(await idsOf(here, { order: 'fit' })).toEqual(['j9', 'j7', 'j5']);
    expect((await here.all()).tally).toEqual({ scored: 5, strong: 2 });
  });

  it('are the ones there now, each as it’s kept now, in the order they go on in', async () => {
    const { scores, come } = fitting(['j9']);
    const before = new JobsHere(every(jobs(2, 3, 5, 7)), { ...READ, scores });
    await before.workOut(WANTED);
    // One was changed between the two, one's gone, and one's new.
    const now = [job(9, { createdAt: 1_000 }), job(2, { title: 'Diver' }), ...jobs(5, 7)];
    const here = new JobsHere(every(now), { ...READ, scores }, before);
    const working = here.workOut(WANTED);
    const shown = async (order: PageAsked['order']) =>
      (await here.page(asked({ order, size: 9 }))).rows?.map(({ job: { id, title } }) => [
        id,
        title,
      ]);
    const fifth = ['j5', 'Purser'];
    expect(await idsOf(here, { order: 'fit' })).toEqual(['j7', 'j5', 'j2']);
    const told = tellings(here);
    await here.become('j5', job(5, { title: 'Purser' }));
    expect(told).toHaveBeenCalledOnce();
    expect(await shown('fit')).toEqual([['j7', 'Harbour Pilot 7'], fifth, ['j2', 'Diver']]);
    // One that's by another id once it's kept has its place still, by its own fit.
    await here.become('j7', job(1));
    expect(await shown('fit')).toEqual([fifth, ['j2', 'Diver'], ['j1', 'Harbour Pilot 1']]);
    // One joined to one they keep is that one, once.
    await here.become('j1', job(2, { title: 'Diver' }));
    expect(await shown('fit')).toEqual([fifth, ['j2', 'Diver']]);
    expect(await shown('newest')).toEqual([['j9', 'Harbour Pilot 9'], ['j2', 'Diver'], fifth]);

    come();
    await working;
    expect(await shown('fit')).toEqual([['j9', 'Harbour Pilot 9'], fifth, ['j2', 'Diver']]);
  });

  it('go on with the languages that are known, until each of these has its fit', async () => {
    const { scores, come } = fitting(['j9']);
    const before = new JobsHere(every(jobs(2, 5)), { ...READ, scores });
    const english = { search: { languages: ['English'] } };
    // None is known on a first look, so none's left out until they all are.
    expect(await idsOf(before, english)).toEqual(['j2', 'j5']);
    await before.workOut(WANTED);
    expect(await idsOf(before, english)).toEqual(['j5']);

    const newest = job(9, { createdAt: 1_000 });
    const here = new JobsHere(every([newest, ...jobs(2, 5)]), { ...READ, scores }, before);
    const working = here.workOut(WANTED);
    expect(await idsOf(here, english)).toEqual(['j9', 'j5']);
    expect((await here.all()).languages).toEqual([{ count: 2 }, { asked: ['Danish'], count: 1 }]);

    come();
    await working;
    expect(await idsOf(here, english)).toEqual(['j9', 'j5']);
  });

  it('have no order to go on in after no jobs, ones with none, or without a profile', async () => {
    const { scores } = fitting();
    const none = new JobsHere(every([]), { ...READ, scores });
    const early = new JobsHere(every(jobs(2)), { ...READ, scores });
    const plain = new JobsHere(every(jobs(1)), READ);
    for (const [before, its] of [[none, scores], [early, scores], [plain]] as const) {
      const here = new JobsHere(every(jobs(1, 2)), { ...READ, scores: its }, before);
      expect((await here.page(asked({ order: 'fit' }))).rows).toBeUndefined();
      expect(here.hasOrder()).toBe(false);
    }
    // One that goes on in an order has it to go on in for the next.
    const here = new JobsHere(every(jobs(1)), { ...READ, scores });
    await here.workOut(WANTED);
    const next = new JobsHere(every(jobs(1, 2)), { ...READ, scores }, here);
    const last = new JobsHere(every(jobs(1, 2, 3)), { ...READ, scores }, next);
    expect(await idsOf(last, { order: 'fit' })).toEqual(['j1']);
  });

  it('work out the fit of one that has changed since the fits were worked out', async () => {
    const { scores, read } = fitting();
    await new JobsHere(every(jobs(1, 2)), { ...READ, scores }).workOut(WANTED);
    const also = { source: 'lever', sourceId: 'harbour/1', listing: 'https://example.com/1' };
    const here = new JobsHere(every([job(1, { alsoOn: [also] }), job(2)]), { ...READ, scores });
    const told = tellings(here);
    await here.workOut(WANTED);
    expect(read).toEqual([['j1', 'j2'], ['j1']]);
    expect(told).toHaveBeenCalledOnce();
    // There's nothing to say where none has.
    const same = new JobsHere(every(jobs(2)), { ...READ, scores });
    const heard = tellings(same);
    await same.workOut(WANTED);
    expect(heard).not.toHaveBeenCalled();
  });

  it('tell nobody once they’re no longer wanted, or it isn’t listening', async () => {
    const { scores, come } = fitting(['j1']);
    const here = new JobsHere(every(jobs(1, 2)), { ...READ, scores });
    const told = tellings(here);
    const gone = new AbortController();
    const working = here.workOut(gone.signal);
    gone.abort();
    come();
    await working;
    expect(told).not.toHaveBeenCalled();

    const left = vi.fn();
    here.subscribe(left)();
    await here.become('j1', job(1, { title: 'Deckhand' }));
    expect(told).toHaveBeenCalledOnce();
    expect(left).not.toHaveBeenCalled();
  });

  it('take a job as it’s now kept, in its place, or in the place of one like it', async () => {
    const { scores } = fitting();
    const here = new JobsHere(every(jobs(1, 2, 3, 4)), { ...READ, scores });
    await here.workOut(WANTED);
    const told = tellings(here);
    await here.become('j2', job(2, { title: 'Deckhand' }));
    expect(told).toHaveBeenCalledTimes(1);
    expect(await here.jobAt('j2')).toMatchObject({ job: { title: 'Deckhand' }, score: 20 });
    // By another id, as one on the board is once it's kept: with its own fit, in the other's place.
    await here.become('j3', job(8, { createdAt: 997 }));
    expect(told).toHaveBeenCalledTimes(2);
    expect(await here.jobAt('j3')).toBeUndefined();
    expect(await idsOf(here, { size: 9 })).toEqual(['j1', 'j2', 'j8', 'j4']);
    expect(await idsOf(here, { order: 'fit' })).toEqual(['j8', 'j4', 'j2']);
    // Joined to one that's listed itself, there's one of them.
    await here.become('j1', job(4, { title: 'Purser' }));
    expect(await idsOf(here, { size: 9 })).toEqual(['j2', 'j8', 'j4']);
    expect((await here.jobAt('j4'))?.job.title).toBe('Purser');
    // One that isn't among them adds nothing.
    await here.become('j7', job(7));
    expect((await here.all()).count).toBe(3);
  });

  describe('beside the board’s table', () => {
    const board = tableOf([
      {
        employer: { board: 'ashby', name: 'northwind', company: 'Northwind Freight' },
        jobs: [
          ...['Purser', 'Cook', 'Diver', 'Deckhand'].map((title, at) => ({
            ...{ job: String(at + 1), title, places: ['Ystad'], countries: ['SE'], regions: [] },
            ...{ remote: false, foundAt: 1 },
            asks: { title: [], terms: [], languages: title === 'Diver' ? ['Danish'] : [] },
          })),
        ],
      },
    ]);
    const table = openTable(board);
    const over: TableHere = {
      ...{ table, lists: listsOver(table), isWhole: true },
      fits: { table: Uint8Array.of(96, 0, 56, 41), lacks: ([first]) => first },
    };
    const named = (at: number) => ({ source: 'ashby', sourceId: `northwind/${String(at)}` });
    const row = (id: string, score?: number, asksFor?: string) => [id, score, asksFor];
    const rowsOf = async (here: JobsHere, over: Partial<PageAsked> = {}) =>
      (await here.page(asked({ size: 9, ...over }))).rows?.map(({ job: its, score, asksFor }) =>
        row(its.id, score, asksFor),
      );
    const on = (at: number) => `board|ashby|northwind/${String(at)}`;

    it('are one list, each with its own fit, the kept ones’ from their postings or the table', async () => {
      const { scores, come, read } = fitting(['j5']);
      // Three of the table’s are ones they keep, two with no posting read here.
      const mine = [
        ...[job(5), job(6, { ...named(3), id: 'kept 3' }), job(7, { ...named(2), id: 'kept 2' })],
        job(8, named(4)),
      ];
      const here = new JobsHere(every(mine), { ...READ, scores, over });
      const told = tellings(here);
      // What the board says is there from the first, and the rest as it comes.
      const newest = [row('j5'), row('kept 3', 55, 'Danish'), row('kept 2'), row('j8', 40)];
      expect(await rowsOf(here)).toEqual([...newest, row(on(1), 95)]);
      expect(read).toEqual([['j5', 'kept 3', 'kept 2', 'j8']]);
      expect(await rowsOf(here, { order: 'fit' })).toBeUndefined();
      expect((await here.all()).count).toBe(5);

      const working = here.workOut(WANTED);
      come();
      await working;
      await vi.waitFor(() => {
        expect(told).toHaveBeenCalled();
      });
      expect(await rowsOf(here, { order: 'fit' })).toEqual([
        ...[row(on(1), 95), row('j8', 80, 'Danish'), row('kept 3', 55, 'Danish')],
        ...[row('j5', 50), row('kept 2')],
      ]);
      expect((await here.all()).tally).toEqual({ scored: 4, strong: 2 });
      expect((await here.jobAt('kept 3'))?.job.said?.countries).toEqual(['SE']);
    });

    it('say why the best of them fits, and what does of one by its address', async () => {
      const { scores } = fitting();
      const fitOf = (at: number) => ({
        ...{ score: [95, 0, 55, 40][at] ?? 0, gaps: [], words: [] },
        fits: [{ kind: 'terms' as const, terms: [`place ${String(at)}`] }],
      });
      const fitAt = vi.fn(fitOf);
      const seen = { ...over, fitAt, there: Uint8Array.of(1, 1, 1, 0) };
      const here = new JobsHere(every([]), { ...READ, scores, over: seen });
      const whyIn = async (its: JobsHere, sent: string[] = []) => {
        const { best, why } = await its.page(asked({ order: 'fit', sent: new Set(sent) }));
        return [best, why];
      };
      expect(await whyIn(here)).toEqual([on(1), fitOf(0).fits]);
      expect(await whyIn(here, [on(1)])).toEqual([undefined, undefined]);
      expect((await here.jobAt(on(3)))?.fit).toEqual(fitOf(2));
      expect(await here.jobAt(on(9))).toBeUndefined();
      expect(fitAt.mock.calls).toEqual([[0], [2]]);

      // What its own posting says comes first, and one on none of the board has nothing there. One
      // that's there twice goes by the listing in the countries chosen.
      const [also] = [{ ...named(1), listing: 'https://example.com/1' }];
      const mine = [job(8, named(1)), job(5), job(6, { ...named(4), id: 'both', alsoOn: [also] })];
      const kept = new JobsHere(every(mine.slice(0, 2)), { ...READ, scores, over: seen });
      await kept.workOut(WANTED);
      expect(await whyIn(kept)).toEqual(['j8', [{ kind: 'terms', terms: ['80'] }]]);
      expect((await kept.jobAt('j8'))?.fit).toEqual(fitOf(0));
      expect((await kept.jobAt('j5'))?.fit).toBeUndefined();
      for (const [there, at] of [
        [Uint8Array.of(1, 0, 0, 0), 0],
        [Uint8Array.of(0, 0, 0, 1), 3],
      ] as const) {
        const both = new JobsHere(every(mine.slice(2)), { ...READ, over: { ...seen, there } });
        expect((await both.jobAt('both'))?.fit).toEqual(fitOf(at));
      }
    });

    it('have no fit for one whose own opening has gone, though a second board has it as another', async () => {
      const table = openTable({ ...board, also: [[1, 'work-at-a-startup', 'northwind', '4021']] });
      const second = {
        ...({ source: 'work-at-a-startup', sourceId: 'northwind/4021' } as const),
        listing: 'https://www.workatastartup.com/jobs/4021',
      };
      const fitAt = (at: number) => ({ score: at, fits: [], gaps: [], words: [] });
      const here = new JobsHere(every([job(8, { ...named(9), alsoOn: [second] })]), {
        ...{ ...READ, over: { ...over, table, lists: listsOver(table), fitAt } },
      });
      expect((await rowsOf(here))?.map(([id]) => id)).toEqual(['j8', on(1), on(2), on(3), on(4)]);
      expect((await here.jobAt(on(2)))?.fit?.score).toBe(1);
      expect((await here.jobAt('j8'))?.fit).toBeUndefined();
    });

    it('go best fit first by the fits there are, while others of the board’s are to come', async () => {
      const { scores, come } = fitting(['j5']);
      const with1 = (hasFits: boolean, table = over.fits?.table ?? Uint8Array.of()) =>
        [
          every([], { lacksFits: true, hasFits }),
          { ...READ, scores, over: { ...over, fits: { table, lacks: () => undefined } } },
        ] as const;
      const here = new JobsHere(...with1(true));
      expect(here.hasOrder()).toBe(true);
      const theirs = [row(on(1), 95), row(on(3), 55), row(on(4), 40), row(on(2))];
      expect(await rowsOf(here, { order: 'fit' })).toEqual(theirs);
      expect((await here.all()).tally).toEqual({ scored: 3, strong: 1 });

      // With none there's no order, but the one there was before.
      const none = new JobsHere(...with1(false));
      expect([none.hasOrder(), await rowsOf(none, { order: 'fit' })]).toEqual([false, undefined]);
      const [its, read] = with1(false, Uint8Array.of(0, 0, 0, 0));
      const after = new JobsHere(its, read, here);
      expect((await after.all()).tally).toEqual({ scored: 0, strong: 0 });

      // The ones they keep are still waited for.
      const kept = new JobsHere(every(jobs(5), { lacksFits: true, hasFits: true }), {
        ...{ ...READ, scores, over },
      });
      const told = tellings(kept);
      const working = kept.workOut(WANTED);
      expect(await rowsOf(kept, { order: 'fit' })).toBeUndefined();
      come();
      await working;
      expect(told).toHaveBeenCalledOnce();
      expect((await kept.all()).tally).toEqual({ scored: 4, strong: 1 });
    });

    it('go by the table where none are kept, with nothing to wait for', async () => {
      const { scores } = fitting();
      const here = new JobsHere(every([]), { ...READ, scores, over });
      expect((await here.page(asked({ order: 'fit' }))).best).toBe(on(1));
      const told = tellings(here);
      await here.workOut(WANTED);
      await rowsOf(here);
      await scores.ask([]);
      expect(told).not.toHaveBeenCalled();
      const none = new JobsHere(every([]), { ...READ, over });
      expect(await rowsOf(none)).toEqual([1, 2, 3, 4].map((at) => row(on(at))));
    });

    it('take one of the table’s as it’s kept, or in the place of the one it’s joined to', async () => {
      const { scores } = fitting();
      const here = new JobsHere(every(jobs(5)), { ...READ, scores, over });
      await here.workOut(WANTED);
      const told = tellings(here);
      // Kept from the board, with more known of it.
      await here.become(on(2), job(20, { ...named(2), id: on(2), title: 'Night Cook' }));
      expect(told).toHaveBeenCalledOnce();
      expect((await here.jobAt(on(2)))?.job).toMatchObject({ title: 'Night Cook' });
      expect((await here.all()).count).toBe(5);
      // Joined to one they’ve kept from elsewhere, which is now the board’s as well.
      const also = { ...named(1), listing: 'https://example.com/1' };
      await here.become(on(1), job(5, { alsoOn: [also] }));
      expect((await here.all()).count).toBe(4);
      expect((await here.jobAt(on(1)))?.job.id).toBe('j5');
      expect((await here.jobAt('j5'))?.job.said?.countries).toEqual(['SE']);
      // One that’s neither kept nor the board’s adds nothing.
      await here.become('j7', job(7));
      expect((await here.all()).count).toBe(4);
    });

    it('go on best fit first with the board’s, and with one as it’s kept, while a new one’s fit is in work', async () => {
      const { scores, come } = fitting(['j9']);
      // The board’s have one from the first, with none kept.
      const before = new JobsHere(every([]), { ...READ, scores, over });
      expect(before.hasOrder()).toBe(true);
      const mine = new JobsHere(every(jobs(5)), { ...READ, scores, over }, before);
      await mine.workOut(WANTED);
      const here = new JobsHere(every(jobs(5, 9)), { ...READ, scores, over }, mine);
      const working = here.workOut(WANTED);
      const theirs = [row(on(3), 55, 'Danish'), row('j5', 50), row(on(4), 40), row(on(2))];
      expect(await rowsOf(here, { order: 'fit' })).toEqual([row(on(1), 95), ...theirs]);
      await here.become(on(1), job(6, { ...named(1), id: on(1) }));
      expect(await rowsOf(here, { order: 'fit' })).toEqual([row(on(1), 95), ...theirs]);
      expect((await here.all()).tally).toBeUndefined();

      come();
      await working;
      expect(await rowsOf(here, { order: 'fit' })).toEqual([
        ...[row(on(1), 95), row('j9', 90), ...theirs],
      ]);
      expect((await here.all()).tally).toEqual({ scored: 5, strong: 2 });
    });

    it('are made ready for a search after whatever’s asked meanwhile', async () => {
      const said: string[] = [];
      const lists: TableHere['lists'] = (of) => {
        const list = over.lists(of);
        const page: JobList['page'] = (asked) => {
          said.push('asked');
          return list.page(asked);
        };
        const ready: JobList['ready'] = (by) => {
          said.push(by);
          list.ready(by);
        };
        return { ...list, page, ready };
      };
      const here = new JobsHere(every(jobs(5)), { ...READ, over: { ...over, lists } });
      const readied = here.ready('role');
      expect((await here.page(asked({ search: { role: 'cook' } }))).found).toBe(1);
      expect(said).toEqual(['asked']);
      await readied;
      expect(said).toEqual(['asked', 'role']);
    });

    it('leave out what’s elsewhere, and what’s gone, but for its address', async () => {
      const mine = [
        job(1, { ...named(1), id: on(1) }),
        job(2, { ...named(4), id: on(4), title: 'Night Deckhand' }),
        job(3, { ...named(9), id: on(9) }),
      ];
      const there = Uint8Array.of(1, 1, 0, 0);
      const here = new JobsHere(every(mine), { ...READ, over: { ...over, there } });
      expect(await rowsOf(here)).toEqual([row(on(1)), row(on(2))]);
      for (const at of [3, 4, 9]) expect((await here.jobAt(on(at)))?.job.id).toBe(on(at));
      // One they keep is as they keep it, and so is one they open there.
      expect((await here.jobAt(on(4)))?.job.title).toBe('Night Deckhand');
      await here.become(on(3), job(4, { ...named(3), id: on(3), title: 'Night Diver' }));
      expect((await here.jobAt(on(3)))?.job.title).toBe('Night Diver');
      expect((await here.all()).count).toBe(2);
    });
  });
});
