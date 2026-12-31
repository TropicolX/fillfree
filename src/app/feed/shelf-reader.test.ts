import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { BoardEmployer, BoardJob, EmployerJobs } from '../../job-board/job';
import { shelvesHere } from '../../job-board/kept-shelves';
import { keepBoard } from '../../job-board/kept-shelves.fixture';
import { SHELF_INDEX } from '../../job-board/shelf-index';
import type { FitAgainst } from '../../jobs/fit/against';
import { fitter } from '../../jobs/fit/fit';
import type { JobInput } from '../../jobs/job';
import { JobsRepository } from '../../jobs/jobs-repository';
import type { JobSearch } from '../../jobs/search';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import type { AskedJobs } from './asked-jobs';
import type { FitInUse } from './fit-scores';
import { jobsReader, type ReadAs } from './read-jobs';
import { shelfReader } from './shelf-reader';

/* Every job there is, with the board's read from the shelves it's kept on. */

const NORTHWIND = { board: 'ashby', name: 'northwind', company: 'Northwind Freight' } as const;
const HARBOUR = { board: 'lever', name: 'harbour', company: 'Harbour Ferries' } as const;
const WANTED = new AbortController().signal;

const sailor = Profile.parse({
  ...{ id: 'p', createdAt: 0, updatedAt: 0, name: 'Pilotage' },
  contact: { location: { country: 'Sweden' } },
  ...{ headline: 'Harbour Pilot', summary: 'I pilot ships in with sonar.' },
  experience: [
    { id: 'e', title: 'Harbour Pilot', company: 'Kelpline', start: '2019-02', end: null },
  ],
  skills: [{ id: 's', name: 'Tidal charts' }],
});
const against: FitAgainst = { profile: sailor, now: new Date('2027-03-02') };
const fit: FitInUse = { of: fitter(against) ?? (() => undefined), against };

const asking = (languages: string[], ...terms: string[]) => ({
  ...{ title: ['harbour', 'pilot'], languages },
  terms: terms.map((key) => ({ key, shown: key, weight: 2, asked: true })),
});
const job = (id: string, over: Partial<BoardJob> = {}): BoardJob => ({
  ...{ job: id, title: 'Harbour Pilot', places: ['Ystad'], countries: ['SE'], regions: [] },
  ...{ remote: false, foundAt: 5, asks: asking([], 'tidal chart') },
  ...over,
});
const by = (employer: BoardEmployer, ...jobs: BoardJob[]): EmployerJobs => ({ employer, jobs });
/** Two jobs in Sweden, one of which asks for more than they have, and one in Germany. */
const SE = [
  by(
    NORTHWIND,
    job('1'),
    job('2', { title: 'Night Cook', asks: asking(['Danish'], 'galley', 'oven') }),
  ),
];
const DE = [by(HARBOUR, job('3', { countries: ['DE'], title: 'Diver' }))];
const PILOT = 'board|ashby|northwind/1';
const COOK = 'board|ashby|northwind/2';

let db: AppDb;
/** The profile in use. */
let profile: Profile | undefined;
let settings: SettingsRepository;
let jobs: JobsRepository;
let logged: [LogLevel, string][];
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  profile = sailor;
  settings = new SettingsRepository(db);
  jobs = new JobsRepository(db);
  logged = [];
  onTestFinished(setLogSink((level, message) => logged.push([level, message])));
});
afterEach(async () => {
  vi.restoreAllMocks();
  db.close();
  await Dexie.delete(db.name);
});

const reader = () =>
  jobsReader({
    jobs: () => jobs.newestFirst(),
    board: shelfReader({ db, settings, profile: () => Promise.resolve(profile) }),
    postings: (ids) => Promise.resolve(ids.map(() => undefined)),
  });
/** A job the feed keeps. */
const fromFeed = (over: Partial<JobInput> = {}) =>
  jobs.create({
    ...{ source: 'remote-ok', sourceId: '8', title: 'Purser', company: 'Kelpline' },
    ...{ place: 'Ystad', listing: 'https://example.com/purser', ...over },
  });
/** Keeps a job of the board's, as it's opened. */
async function keepOne(here: AskedJobs, id: string) {
  const opened = await here.jobAt(id);
  if (opened === undefined) throw new Error(`${id} isn’t there`);
  return jobs.keepFromBoard(opened.job);
}
const newest = { search: {}, order: 'newest', page: 1, size: 9, sent: new Set<string>() } as const;
const best = { ...newest, order: 'fit' } as const;
const idsOf = async (here: AskedJobs, search: JobSearch = {}) =>
  new Set((await here.page({ ...newest, search })).rows?.map(({ job: its }) => its.id));
/** The one job that's listed twice in some of these, each of them with its row. */
const EACH_PILOT: JobSearch = { title: 'Harbour Pilot', role: 'at Northwind Freight' };

describe('every job there is, with the board’s on its shelves', () => {
  it('is the kept ones and the board’s in the places chosen, with what’s known of them', async () => {
    await keepBoard(db, { SE, DE }, { at: 7, coming: ['others'] });
    await settings.set('boardPlaces', ['SE', 'NO']);
    await settings.set('boardSeenAt', 4);
    await settings.set('workIn', ['NO']);
    const mine = await fromFeed();
    const here = await reader()({ since: mine.createdAt });
    expect(await idsOf(here)).toEqual(new Set([mine.id, PILOT, COOK]));
    expect(here.read).toMatchObject({
      here: 2,
      ...{ places: ['SE', 'NO'], coming: ['NO'], theirs: ['NO'], newest: mine.createdAt },
      ...{ at: { files: 7, startupJobs: 0 } },
      look: { feed: mine.createdAt, files: 4, startupJobs: 0 },
    });
    // The board's came since they last looked at it, and the feed's hadn't.
    const { rows = [] } = await here.page(newest);
    expect(rows.map((row) => row.isNew)).toEqual([false, true, true]);
    expect(Date.now() - here.read.readAt).toBeLessThan(1_000);
    expect(logged).toEqual([]);
  });

  it('lists one opened from the board until all of the board has come', async () => {
    await keepBoard(db, { SE }, { at: 7 });
    await settings.set('boardPlaces', ['SE']);
    const read = reader();
    await keepOne(await read({ since: 0 }), PILOT);

    await keepBoard(db, {}, { at: 7, coming: ['SE'] });
    const coming = await read({ since: 0 });
    expect(coming.read.coming).toEqual(['SE']);
    expect(await idsOf(coming)).toEqual(new Set([PILOT]));
    // The board has come without it.
    await keepBoard(db, { DE }, { at: 8 });
    const here = await read({ since: 0 });
    expect(here.read.coming).toEqual([]);
    expect(await idsOf(here)).toEqual(new Set());
    expect((await here.jobAt(PILOT))?.job.id).toBe(PILOT);
  });

  it('starts with every job, and tells which are where they can work, or else live', async () => {
    await keepBoard(db, { SE, DE }, { at: 7 });
    const read = reader();
    const here = await read({ since: 0 });
    expect(here.read).toMatchObject({ places: ['everywhere'], coming: [], theirs: ['SE'] });
    expect((await idsOf(here)).size).toBeGreaterThan(2);

    await settings.set('workIn', ['DE']);
    const inGermany = { places: ['everywhere'], theirs: ['DE'] };
    expect((await read({ since: 0 })).read).toMatchObject(inGermany);

    await settings.set('workIn', null);
    profile = undefined;
    expect((await read({ since: 0 })).read).toMatchObject({ places: ['everywhere'], theirs: [] });
  });

  it('lists none of the board’s where they turned it off', async () => {
    await keepBoard(db, { SE }, { at: 7 });
    await settings.set('boardPlaces', ['SE']);
    await keepOne(await reader()({ since: 0 }), PILOT);
    const mine = await fromFeed();

    await settings.set('boardPlaces', []);
    // Nor is one they've opened, though it could be among those still to come.
    await keepBoard(db, { DE }, { at: 8, coming: ['SE'] });
    const here = await reader()({ since: 0, fit });
    expect(await idsOf(here)).toEqual(new Set([mine.id]));
    expect((await here.jobAt(PILOT))?.job.id).toBe(PILOT);
    expect(here.read).toMatchObject({ places: [], coming: [], theirs: ['SE'] });
  });

  it('joins one of the board’s to the same job they’ve kept from elsewhere', async () => {
    await settings.set('boardPlaces', ['SE']);
    const mine = await fromFeed({ title: 'Harbour Pilot', company: 'Northwind Freight' });
    const read = reader();
    await read({ since: 0 });
    await keepBoard(db, { SE }, { at: 7 });
    expect((await jobs.get(mine.id))?.listed).toEqual(['remote-ok|8']);
    const here = await read({ since: 0 });
    expect(await idsOf(here)).toEqual(new Set([mine.id, COOK]));
    expect((await here.jobAt(PILOT))?.job).toMatchObject({ id: mine.id, source: 'ashby' });
    expect((await jobs.get(mine.id))?.listed).toEqual(['ashby|northwind/1', 'remote-ok|8']);
  });

  it('keeps one with each board it’s on once the board says, so another there is another job', async () => {
    const freight = {
      board: 'work-at-a-startup',
      name: 'freight',
      company: NORTHWIND.company,
    } as const;
    await settings.set('boardPlaces', ['SE']);
    await keepBoard(db, { SE }, { at: 7 });
    const read = reader();
    await keepOne(await read({ since: 0 }), PILOT);

    const also = [{ board: freight.board, name: freight.name, job: '4021' }];
    const newer = [by(NORTHWIND, job('1', { also })), by(freight, job('4022'))];
    await keepBoard(db, { SE: newer }, { at: 8 });
    const second = 'board|work-at-a-startup|freight/4022';
    const here = await read({ since: 0 });
    expect(await idsOf(here)).toEqual(new Set([PILOT, second]));
    const kept = await jobs.get(PILOT);
    expect(kept?.listed).toEqual(['ashby|northwind/1', 'work-at-a-startup|freight/4021']);
    expect((await keepOne(here, second)).id).toBe(second);
    expect(await idsOf(await read({ since: 0 }))).toEqual(new Set([PILOT, second]));
    // It's written once, and not each time the board's read.
    expect(await jobs.get(PILOT)).toEqual(kept);
  });

  it('lists the two beside each other where they can’t be joined', async () => {
    await keepBoard(db, { SE }, { at: 7 });
    await settings.set('boardPlaces', ['SE']);
    const mine = await fromFeed({ title: 'Harbour Pilot', company: 'Northwind Freight' });
    vi.spyOn(JobsRepository.prototype, 'join').mockRejectedValue(new Error('Disk full.'));
    const here = await reader()({ since: 0 });
    expect(await idsOf(here, EACH_PILOT)).toEqual(new Set([mine.id, PILOT]));
    expect(logged).toEqual([
      ['warn', 'Jobs: a job on the board wasn’t joined to the one they’ve kept'],
    ]);
  });

  it('is the feed’s alone where the board can’t be read', async () => {
    await keepBoard(db, { SE }, { at: 7 });
    await settings.set('boardPlaces', ['SE']);
    const mine = await fromFeed();
    vi.spyOn(settings, 'get').mockRejectedValue(new Error('Database closed.'));
    const here = await reader()({ since: 3 });
    expect(await idsOf(here)).toEqual(new Set([mine.id]));
    expect(here.read).toMatchObject({ places: [], look: { feed: 3, files: 0, startupJobs: 0 } });
    expect(logged).toContainEqual(['warn', 'Jobs: the job board couldn’t be read']);
  });

  it('has the ones that take their place in the same look', async () => {
    await keepBoard(db, { SE }, { at: 7 });
    await settings.set('boardPlaces', ['SE']);
    const read = reader();
    const here = await read({ since: 9 });
    await keepBoard(db, { SE: [by(NORTHWIND, job('1'), job('4'))] }, { at: 8 });
    const next = await read({ since: 20, before: () => here });
    expect(next.read.look).toEqual({ feed: 9, files: 0, startupJobs: 0 });
    expect(next.read.at.files).toBe(8);
  });

  it('lists one of Startup Jobs’ they’ve kept, though its employer’s own board has it too', async () => {
    await settings.set('boardPlaces', ['SE']);
    const employer = { name: 'northwind', company: 'Northwind Freight' };
    const theirs = { id: '71', employer, job: job('harbour-pilot-71'), readAt: 1 };
    await db.startupJobs.put(theirs);
    const read = reader();
    const id = 'board|startup-jobs|71';
    await keepOne(await read({ since: 0 }), id);
    // Not joined to that until the whole board is here.
    await keepBoard(db, { SE }, { at: 7, coming: ['DE'] });
    expect(await idsOf(await read({ since: 0 }), EACH_PILOT)).toEqual(new Set([id, PILOT]));
    await keepBoard(db, { SE }, { at: 7 });
    expect(await idsOf(await read({ since: 0 }))).toEqual(new Set([id, COOK]));
  });
});

describe('the fits of the board’s jobs', () => {
  beforeEach(async () => {
    await keepBoard(db, { SE }, { at: 7 });
    await settings.set('boardPlaces', ['SE']);
  });

  it('are there from the first, with why the best of them fits', async () => {
    const here = await reader()({ since: 0, fit });
    const { rows = [], why, best: first } = await here.page(best);
    expect(rows.map((row) => row.job.id)).toEqual([PILOT, COOK]);
    expect(rows.map(({ asksFor }) => asksFor)).toEqual([undefined, 'Danish']);
    expect(first).toBe(PILOT);
    expect(why).toContainEqual(expect.objectContaining({ kind: 'terms', terms: ['Tidal charts'] }));
    expect((await here.all()).tally).toEqual({ scored: 2, strong: 1 });

    // One by its address has its fit too, listed or kept, as long as there's a profile.
    const opened = await here.jobAt(COOK);
    expect(opened?.fit?.score).toBe(rows[1]?.score);
    expect(opened?.fit?.gaps).toContainEqual({ kind: 'language', language: 'Danish' });
    const kept = await keepOne(here, PILOT);
    await here.become(PILOT, kept);
    expect((await here.jobAt(PILOT))?.fit?.score).toBe(rows[0]?.score);
    const mine = await fromFeed();
    expect((await (await reader()({ since: 0, fit })).jobAt(mine.id))?.fit).toBeUndefined();
    const without = await reader()({ since: 0 });
    expect((await without.page(best)).rows).toBeUndefined();
    expect((await without.jobAt(PILOT))?.fit).toBeUndefined();
  });

  it('are still said of one listed, once a refresh has let go of the words they came from', async () => {
    const here = await reader()({ since: 0, fit });
    const before = await here.jobAt(PILOT);
    expect(before?.fit).toBeDefined();
    const { why } = await here.page(best);
    await db.shelves.clear();
    await keepBoard(db, { SE }, { at: 8 });
    expect(await here.jobAt(PILOT)).toEqual(before);
    expect((await here.page(best)).why).toEqual(why);
  });

  it('are kept while the board and the profile are the same, once every one is known', async () => {
    const read = reader();
    const asked = vi.spyOn(db.shelves, 'bulkGet');
    const scoreOf = async (whose = fit) => {
      asked.mockClear();
      const { rows = [] } = await (await read({ since: 0, fit: whose })).page(newest);
      return [rows.map(({ score }) => score !== undefined), asked.mock.calls.length];
    };
    // One for the shelves' files, none of them there's need of again, and one for the words.
    expect(await scoreOf()).toEqual([[true, true], 2]);
    expect(await scoreOf()).toEqual([[true, true], 1]);
    expect(await scoreOf({ ...fit, against: { ...against } })).toEqual([[true, true], 2]);
    expect(await scoreOf()).toEqual([[true, true], 2]);
    // The words of a board written since come after its tables.
    await keepBoard(db, { SE }, { at: 8, withWords: false });
    expect(await scoreOf()).toEqual([[false, false], 2]);
    await keepBoard(db, { SE }, { at: 8 });
    expect(await scoreOf()).toEqual([[true, true], 2]);
    expect(await scoreOf()).toEqual([[true, true], 1]);
  });

  it('are waited for where one in the places chosen isn’t known, unless they’ve been asked for, with whether any is', async () => {
    await keepBoard(db, { SE, DE }, { at: 8 });
    const names = await db.shelves.toCollection().primaryKeys();
    await db.shelves.bulkDelete(names.filter((name) => name.startsWith('words/SE')));
    const lacks = async (chosen: string[], as: Partial<ReadAs> = { fit }) => {
      await settings.set('boardPlaces', chosen);
      const { read } = await reader()({ since: 0, ...as });
      return [read.lacksFits, read.hasFits, read.lacksFitsElsewhere];
    };
    expect(await lacks(['SE'])).toEqual([true, false, false]);
    expect(await lacks(['SE'], { fit, lastly: true })).toEqual([false, false, false]);
    expect(await lacks(['DE'])).toEqual([false, true, true]);
    expect(await lacks(['DE'], { fit, lastly: true })).toEqual([false, true, false]);
    expect(await lacks(['SE', 'DE'])).toEqual([true, true, false]);
    // With no profile there's none to wait for.
    expect(await lacks(['SE'], {})).toEqual([false, false, false]);
  });

  it('are waited for too where a shelf in the places chosen is here in part', async () => {
    await keepBoard(db, { SE, DE }, { at: 8, coming: ['SE'] });
    const here = await shelvesHere(db);
    const shelves = here?.shelves ?? {};
    const inPart = { ...(shelves['SE'] ?? { jobs: 0, parts: [] }), without: 1 };
    await db.shelves.put({
      ...{ name: SHELF_INDEX, at: 0, coming: ['SE'] },
      shelves: { ...shelves, SE: inPart },
    });
    const readAs = async (chosen: string[], as: Partial<ReadAs> = { fit }) => {
      await settings.set('boardPlaces', chosen);
      const { read } = await reader()({ since: 0, ...as });
      return [read.lacksFits, read.hasFits, read.here];
    };
    expect(await readAs(['SE'])).toEqual([true, true, 1.5]);
    expect(await readAs(['SE'], { fit, lastly: true })).toEqual([false, true, 1.5]);
    // One whole beside it is all there is to those places, whatever else is to come.
    expect(await readAs(['DE'])).toEqual([false, true, 1.5]);
    expect(await readAs(['SE', 'DE'])).toEqual([true, true, 1.5]);
    // There are none here to measure, nor a profile to measure them by.
    expect(await readAs(['FR'])).toEqual([false, false, 1.5]);
    expect(await readAs(['SE'], {})).toEqual([false, false, 1.5]);
  });

  it('go on in their order while the fit of one they’ve kept since is still to come', async () => {
    const read = reader();
    const before = await read({ since: 0, fit });
    const mine = await fromFeed();
    const here = await read({ since: 0, fit, before: () => before });
    const order = async () => (await here.page(best)).rows?.map((row) => row.job.id);
    expect(await order()).toEqual([PILOT, COOK]);
    await here.workOut(WANTED);
    expect(await order()).toEqual([PILOT, COOK, mine.id]);
  });

  it('are left out where they can’t be worked out, with the jobs still listed', async () => {
    const read = reader();
    await read({ since: 0 });
    const bulkGet = vi.spyOn(db.shelves, 'bulkGet');
    bulkGet.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Database closed.'));
    const here = await read({ since: 0, fit });
    expect(await idsOf(here)).toEqual(new Set([PILOT, COOK]));
    expect(logged).toEqual([['warn', 'Jobs: the fits of the board’s jobs couldn’t be worked out']]);
    const opened = await here.jobAt(PILOT);
    expect(opened?.job.id).toBe(PILOT);
    expect(opened?.fit).toBeUndefined();
  });

  it('are none against a profile with nothing to measure', async () => {
    const empty = { ...sailor, headline: '', summary: '', experience: [], skills: [] };
    const here = await reader()({
      ...{ since: 0, fit: { of: () => undefined, against: { ...against, profile: empty } } },
    });
    expect((await here.page(newest)).rows?.map(({ score }) => score)).toEqual([
      ...[undefined, undefined],
    ]);
    await here.workOut(WANTED);
    expect((await here.all()).tally).toEqual({ scored: 0, strong: 0 });
  });
});
