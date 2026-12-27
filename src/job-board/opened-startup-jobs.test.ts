import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inApi } from '../boards/startup-jobs.fixture';
import { KeptReads } from '../jobs/fit/kept-reads';
import { JobsRepository } from '../jobs/jobs-repository';
import { postingKeeper } from '../jobs/postings';
import { KeptLetters } from '../letters/kept-letters';
import { AppDb } from '../storage/db';
import { KeptTailorings } from '../tailoring/kept-tailorings';
import { openedStartupJobs } from './opened-startup-jobs';

/* What's kept of the jobs opened from Startup Jobs, and for how long. */

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse('2026-12-27T09:00:00Z');
const LISTED = { source: 'startup-jobs', sourceId: '71' };

let db: AppDb;
let clock: number;
let asked: { address: string; key: string | null }[];
let waited: number[];
/** What its API gives for a job, by its number: a status, or the job. */
let there: Map<string, unknown>;
let key: string | undefined;
/** What they do while it’s asked. */
let meanwhile: () => Promise<unknown>;
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  clock = START;
  asked = [];
  waited = [];
  there = new Map();
  key = 'sj_harbour';
  parts = words;
  meanwhile = () => Promise.resolve();
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

const words = (pieces: readonly { markup: string }[]) =>
  Promise.resolve(pieces.map(({ markup }) => ({ headings: [], lines: [markup] })));
/** What reads a posting's markup as it's read again. */
let parts: typeof words;

const send = (async (address: string, init?: RequestInit) => {
  asked.push({ address, key: new Headers(init?.headers).get('authorization') });
  await meanwhile();
  const answer = there.get(address.split('/').at(-1) ?? '') ?? 404;
  if (answer === 0) throw new TypeError('Failed to fetch');
  return typeof answer === 'number'
    ? new Response('', { status: answer })
    : Response.json({ data: answer });
}) as typeof fetch;
const goOver = () =>
  openedStartupJobs({
    db,
    key: () => Promise.resolve(key),
    parts: (pieces) => parts([...pieces]),
    send,
    now: () => clock,
    wait: (time) => Promise.resolve(waited.push(time)),
  })();

/** Keeps a job as it's opened from the board, with its posting where that came. */
async function open(posting: string | null = 'We sail every night.', sourceId = '71') {
  const listed = { ...LISTED, sourceId };
  const kept = await new JobsRepository(db).keep({
    ...listed,
    title: 'Fleet Planner',
    company: sourceId === '71' ? 'Kelpline Ports' : 'Harbour Ferries',
    listing: `https://startup.jobs/fleet-planner-${sourceId}`,
  });
  const markup = posting === null ? undefined : [{ markup: posting }];
  const fetch = () => Promise.resolve(markup);
  await postingKeeper(db, words)(kept, listed, { readAt: clock, fetch });
  return kept.id;
}
const ofJob = { title: 'Fleet Planner', company: 'Kelpline Ports' };
/** Its employer's own page and posting, found since. */
async function findOwn() {
  const own = { source: 'lever', sourceId: 'kelpline/7c1' };
  const listing = 'https://jobs.lever.co/kelpline/7c1';
  const kept = await new JobsRepository(db).keep({ ...own, ...ofJob, listing });
  await postingKeeper(db, words)(kept, own, [{ markup: 'We sail at noon.' }]);
}
/** Marks it as listed there still, as the background reads the list. */
const list = () => db.table('startupJobs').put({ id: '71', readAt: clock });
const lines = async (id: string) =>
  (await db.postings.get(id))?.parts.flatMap(({ lines: its }) => its);
const applied = (jobId: string) => db.table('records').put({ id: 'application', jobId });

describe('a job opened from Startup Jobs', () => {
  it('goes with its posting and what their AI made of it, within seven days', async () => {
    const id = await open();
    await db.table('reads').bulkPut([
      { key: 'one', jobId: id, posting: 'its' },
      { key: 'other', jobId: 'other' },
    ]);
    await list();
    clock += 7 * DAY - 1;
    await goOver();
    expect(await lines(id)).toEqual(['We sail every night.']);
    clock += 1;
    await goOver();
    expect([await db.jobs.count(), await db.postings.count()]).toEqual([0, 0]);
    expect(await db.table('reads').toCollection().primaryKeys()).toEqual(['other']);
    expect(asked).toEqual([]);
  });

  it('has its posting read again, for as long as they’ve made something of it', async () => {
    const uses: [string, Record<string, unknown>][] = [
      ['records', { id: 'its' }],
      ['queue', { id: 'its' }],
      ['tailorings', { key: 'its' }],
      ['letters', { key: 'its' }],
      ['bank', { id: 'its', shelf: 'why' }],
    ];
    for (const [table, row] of uses) {
      const id = await open();
      await db.table(table).put({ ...row, jobId: id });
      there.set('71', inApi({ description_html: 'We sail every day.' }));
      asked = [];
      clock += 5 * DAY - 1;
      await goOver();
      expect(asked).toEqual([]);
      clock += 1;
      await goOver();
      expect(asked).toEqual([
        { address: 'https://api.startup.jobs/v1/jobs/71', key: 'Bearer sj_harbour' },
      ]);
      expect(await lines(id)).toEqual(['We sail every day.']);
      // The same words again are as good as new ones.
      clock += 5 * DAY;
      await goOver();
      clock += 4 * DAY;
      await goOver();
      expect(asked).toHaveLength(2);
      expect(await lines(id)).toEqual(['We sail every day.']);
      await db.table(table).clear();
    }
    expect(waited).toEqual(Array<number>(10).fill(3200));
  });

  it('keeps its title and its link in their applications, once its posting has gone', async () => {
    const id = await open();
    await applied(id);
    there.set('71', 404);
    clock += 5 * DAY;
    await goOver();
    expect(await db.postings.count()).toBe(0);
    expect(await db.jobs.get(id)).toMatchObject({ title: 'Fleet Planner' });
    // Nothing's left to ask for.
    await goOver();
    expect(asked).toHaveLength(1);
  });

  it('has its posting asked for again where it couldn’t be read, until seven days are up', async () => {
    const id = await open();
    await applied(id);
    clock += 5 * DAY;
    for (const answer of [0, 503, 401]) {
      there.set('71', answer);
      await goOver();
      expect(await lines(id)).toEqual(['We sail every night.']);
    }
    key = undefined;
    await goOver();
    expect(asked).toHaveLength(3);
    expect(await lines(id)).toEqual(['We sail every night.']);
    clock += 2 * DAY;
    await goOver();
    expect(await db.postings.count()).toBe(0);
    expect(await db.jobs.count()).toBe(1);
  });

  it('stays as they’ve just opened it again, while it was being asked for', async () => {
    const id = await open();
    await applied(id);
    clock += 5 * DAY;
    meanwhile = async () => {
      clock += 1;
      await open('We sail at noon.');
    };
    await goOver();
    expect(asked).toHaveLength(1);
    expect(await lines(id)).toEqual(['We sail at noon.']);
  });

  describe('has its words in what was made of it', () => {
    const PROFILE = { id: 'p1', updatedAt: 10 };
    const NIGHT = 'We sail every night.';
    const planted = [{ source: 'job posting', sentence: NIGHT }];
    const both = () => ({ tailorings: new KeptTailorings(db), letters: new KeptLetters(db) });
    /** Has a closer read, a tailored resume and a letter, each saying what it says. */
    async function make(jobId: string, posting: string) {
      const of = { jobId, profileId: PROFILE.id, posting, profile: PROFILE.updatedAt, at: 1 };
      const { tailorings, letters } = both();
      await new KeptReads(db).keep(jobId, PROFILE, posting, {
        ...{ sentences: ['It fits.'], needs: [] },
        fits: [{ words: 'Your nights at sea', passage: NIGHT }],
      });
      const at = { part: 'summary' } as const;
      const flags: never[] = [];
      await tailorings.keep({
        ...{ ...of, job: ofJob, asked: true, on: [true], planted },
        changes: [{ kind: 'rewrite', at, words: 'Sailed nights.', answers: NIGHT, flags }],
      });
      await letters.keep({
        ...{ ...of, job: { ...ofJob, place: 'Pellworth' }, planted },
        frame: { date: '', to: [], greeting: '', signOff: '', name: '' },
        paragraphs: [{ words: 'I sail at night.', flags }],
      });
    }
    /** How many of the three still say it, for a job. */
    const saying = async (id: string) => {
      const rows = [db.reads, db.tailorings, db.letters].map((table) =>
        table.toCollection().toArray(),
      );
      const all: { jobId: string }[] = (await Promise.all<{ jobId: string }[]>(rows)).flat();
      return all.filter((row) => row.jobId === id && JSON.stringify(row).includes(NIGHT)).length;
    };

    it('until it has new ones, or none', async () => {
      for (const next of [inApi({ description_html: 'We sail every day.' }), 404]) {
        const id = await open();
        const stamp = (await db.postings.get(id))?.stamp ?? '';
        await make(id, stamp);
        await make('other', 'other');
        there.set('71', inApi({ description_html: NIGHT }));
        clock += 5 * DAY;
        await goOver();
        expect(await saying(id)).toBe(3);

        there.set('71', next);
        clock += 5 * DAY;
        await goOver();
        expect(await saying(id)).toBe(0);
        expect(await saying('other')).toBe(3);
        // The resume is out of date, though it comes to say the same again. The letter is theirs.
        const { tailorings, letters } = both();
        expect(await tailorings.of(id, PROFILE, stamp)).toEqual({ changed: true });
        expect((await letters.of(id, PROFILE, stamp))?.letter.paragraphs).toEqual([
          { words: 'I sail at night.', flags: [] },
        ]);
      }
    });

    it('until another takes its place, as they open it again or its employer’s own is found', async () => {
      for (const replace of [() => open('We sail every day.'), findOwn]) {
        const id = await open(NIGHT);
        await make(id, (await db.postings.get(id))?.stamp ?? '');
        clock += 4 * DAY;
        await goOver();
        expect(await saying(id)).toBe(3);
        await replace();
        await goOver();
        expect(asked).toEqual([]);
        expect(await saying(id)).toBe(0);
      }
    });
  });

  it('goes over the rest where one’s posting can’t be read, and lets that go in time too', async () => {
    const id = await open();
    await applied(id);
    await open('We sail at dawn.', '72');
    there.set('71', inApi({ description_html: 'We sail every day.' }));
    parts = () => Promise.reject(new Error('Nothing answers.'));
    clock += 7 * DAY - 1;
    await goOver();
    expect(await db.postings.count()).toBe(2);
    clock += 1;
    await goOver();
    expect(await db.postings.count()).toBe(0);
    expect((await db.jobs.toArray()).map((job) => job.id)).toEqual([id]);
  });

  it('goes over the rest where one can’t be let go', async () => {
    const id = await open();
    await open('We sail at dawn.', '72');
    clock += 7 * DAY;
    vi.spyOn(db.postings, 'delete').mockRejectedValueOnce(new Error('No room.'));
    await goOver();
    expect((await db.postings.toArray()).map(({ jobId }) => jobId)).toEqual([id]);
  });

  it('stays where another source was found to have it, as the ones before it were asked for', async () => {
    await applied(await open());
    const second = await open('We sail at dawn.', '72');
    there.set('71', inApi({ description_html: 'We sail every day.' }));
    clock += 7 * DAY;
    meanwhile = () =>
      new JobsRepository(db).keep({
        ...{ source: 'remote-ok', sourceId: '7', title: 'Fleet Planner' },
        ...{ company: 'Harbour Ferries', listing: 'https://remoteok.com/remote-jobs/7' },
      });
    await goOver();
    expect(asked).toHaveLength(1);
    expect(await db.jobs.get(second)).toMatchObject({ alsoOn: [{ source: 'remote-ok' }] });
    expect(await db.postings.get(second)).toBeUndefined();
  });

  it('gives way to its employer’s own posting, found while it was asked for', async () => {
    const id = await open();
    await applied(id);
    there.set('71', inApi({ description_html: 'We sail every day.' }));
    clock += 5 * DAY;
    meanwhile = findOwn;
    await goOver();
    expect(await lines(id)).toEqual(['We sail at noon.']);
  });

  it('stays without a posting while it’s listed there, and goes after', async () => {
    await open(null);
    await list();
    clock += 8 * DAY;
    await goOver();
    expect(await db.jobs.count()).toBe(1);
    await db.startupJobs.clear();
    await goOver();
    expect(await db.jobs.count()).toBe(0);
  });

  it('stays where another source has it too, with that one’s posting', async () => {
    for (const [source, listing] of [
      ['lever', 'https://jobs.lever.co/kelpline/7c1'],
      ['remote-ok', 'https://remoteok.com/remote-jobs/7'],
    ] as const) {
      await db.jobs.clear();
      const id = await open(null);
      const theirs = { source, sourceId: '7' };
      const said = { title: 'Fleet Planner', company: 'Kelpline Ports', listing };
      expect((await new JobsRepository(db).keep({ ...theirs, ...said })).id).toBe(id);
      await postingKeeper(db, words)({ id, ...theirs }, theirs, [{ markup: 'We sail at dawn.' }]);
      clock += 8 * DAY;
      await goOver();
      expect(await lines(id)).toEqual(['We sail at dawn.']);
      expect(await db.jobs.count()).toBe(1);
    }
  });

  it('is the only kind that goes', async () => {
    const jobs = new JobsRepository(db);
    const { id } = await jobs.keep({
      ...{ source: 'remote-ok', sourceId: '9', title: 'Purser', company: 'Harbour Ferries' },
      listing: 'https://remoteok.com/remote-jobs/9',
    });
    clock += 30 * DAY;
    await goOver();
    expect(await db.jobs.get(id)).toBeDefined();
  });
});
