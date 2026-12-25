import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { ShownAt } from '../../errors/Failure';
import { packed } from '../../job-board/file';
import type { BoardJob, EmployerJobs } from '../../job-board/job';
import { asksOf } from '../../jobs/fit/asks';
import { fitter } from '../../jobs/fit/fit';
import { JobsRepository } from '../../jobs/jobs-repository';
import { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { jobBoard } from './job-board';
import { JobsPage } from './JobsPage';

/* The job board's jobs on the Jobs page (DESIGN 7), from files as the background keeps them. */

const HOUR = 3_600_000;
/** Now, to the hour, as a file says when its jobs were posted. */
const NOW = Math.floor(Date.now() / HOUR) * HOUR;
const NORTHWIND = { board: 'lever', name: 'northwind', company: 'Northwind Freight' } as const;

/** What each job's posting says it asks for, as it's read. */
const PARTS = [{ headings: ['Requirements'], lines: ['Tidal modelling', 'Route planning'] }];

/** Someone who has both of what every job here asks for. */
const PROFILE = Profile.parse({
  id: 'p',
  createdAt: 0,
  updatedAt: 0,
  name: 'Ferry roles',
  headline: 'Software engineer',
  skills: [
    { id: 'a', name: 'Tidal modelling' },
    { id: 'b', name: 'Route planning' },
  ],
});

const fitOf = fitter({ profile: PROFILE, now: new Date(NOW) }) ?? (() => undefined);
/** A job's fit as it's worked out from its posting. */
const fitFrom = (title: string) => {
  const asks = asksOf({ title, company: NORTHWIND.company, place: '' }, PARTS);
  return `Fit ${String(asks && fitOf(asks)?.score)} of 100`;
};

const job = (id: string, over: Partial<BoardJob> = {}): BoardJob => {
  const title = over.title ?? `Software Engineer ${id}`;
  const asks = asksOf({ title, company: NORTHWIND.company, place: '' }, PARTS);
  return {
    job: id,
    title,
    places: ['Ystad, Sweden'],
    countries: ['SE'],
    regions: [],
    remote: false,
    postedAt: NOW - Number(id) * HOUR,
    foundAt: 1000,
    ...(asks && { asks }),
    ...over,
  };
};

const NONE_QUEUED = new Map();
const NONE_SAVED: never[] = [];

let db: AppDb;
let settings: SettingsRepository;
let root: Root | undefined;
/** How often the page read the job board, and up to when it said the feed was looked at. */
let reads: number;
let lookedAt: number | undefined;
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  settings = new SettingsRepository(db);
  reads = 0;
  lookedAt = undefined;
  history.replaceState(null, '', '#/jobs');
});
afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.innerHTML = '';
  history.replaceState(null, '', location.pathname);
  db.close();
  await Dexie.delete(db.name);
});

const gzipped = async (data: unknown) => {
  const stream = new Blob([JSON.stringify(data)]).stream();
  const zipped = stream.pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(zipped).arrayBuffer());
};

/**
 * Keeps a run's index and its files, as the background does: each place's there is, or only those
 * that have come.
 */
async function kept(
  at: number,
  places: Record<string, BoardJob[]>,
  come: readonly string[] = Object.keys(places),
) {
  const files = Object.entries(places).map(([place, jobs]) => {
    const held: EmployerJobs[] = [{ employer: NORTHWIND, jobs }];
    return { place, jobs: jobs.length, name: `${place}-${String(at)}`, held };
  });
  const rows = await Promise.all(
    files
      .filter(({ place }) => come.includes(place))
      .map(async ({ name, held }) => ({ name, bytes: await gzipped(packed(held)) })),
  );
  const index = {
    at,
    jobs: 9,
    places: Object.fromEntries(files.map(({ place, jobs, name }) => [place, { jobs, file: name }])),
  };
  await db.transaction('rw', db.board, async () => {
    await db.board.clear();
    await db.board.bulkPut([...rows, { name: 'index.json', index }]);
  });
}

/** A job the feed kept, from an employer's board of its own. */
const fromFeed = (at: number) =>
  new JobsRepository(db, { now: () => at }).keep({
    source: 'lever',
    sourceId: 'harbour-ferries/9',
    title: 'Fleet Planner',
    company: 'Harbour Ferries',
    listing: 'https://jobs.lever.co/harbour-ferries/9',
  });

/** Keeps the newest job on the board, as it is once it's opened. */
async function keepFirst() {
  const [first] = (await jobBoard(db, settings).read([])).jobs;
  if (first === undefined) throw new Error('None is listed.');
  return new JobsRepository(db).keepFromBoard(first);
}

function show() {
  const jobs = new JobsRepository(db);
  const board = jobBoard(db, settings);
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const nothing = { subscribe: () => () => undefined };
  flushSync(() => {
    shown.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'jobs' } },
        createElement(JobsPage, {
          jobs: () => jobs.newestFirst(),
          jobBoard: {
            ...board,
            read: (kept) => {
              reads += 1;
              return board.read(kept);
            },
          },
          seenAt: () => settings.get('feedSeenAt'),
          fresh: {
            ...nothing,
            count: () => 0,
            seen: (at) => {
              lookedAt = at;
            },
          },
          lookUp: (each) => Promise.resolve(each),
          queued: { ...nothing, value: () => NONE_QUEUED },
          queueing: {
            add: () => Promise.reject(new Error()),
            takeOut: () => Promise.reject(new Error()),
          },
          searches: { saved: { ...nothing, value: () => NONE_SAVED } } as never,
          fitAgainst: () => Promise.resolve({ of: fitOf }),
          postings: (ids) => db.postings.bulkGet([...ids]),
          resumeVisit: 'https://setup.example/#/resume',
        }),
      ),
    );
  });
}

const list = () => page.getByRole('list', { name: 'Jobs' });
const row = (at: number) => list().getByRole('listitem').nth(at);
const titles = () =>
  list()
    .getByRole('listitem')
    .elements()
    .map((row) => row.querySelector('a')?.textContent);

describe('the job board on the Jobs page', () => {
  it('lists the jobs in the countries they chose among the feed’s, each with its fit', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1'), job('3')], DE: [job('4')], EU: [job('5')] });
    await fromFeed(NOW - 2 * HOUR);
    history.replaceState(null, '', '#/jobs?order=newest');
    show();

    // Those open to all of the EU come with Sweden's; Germany's own don't.
    await expect.element(page.getByText('4 jobs')).toBeVisible();
    await expect
      .poll(titles)
      .toEqual([
        'Software Engineer 1',
        'Fleet Planner',
        'Software Engineer 3',
        'Software Engineer 5',
      ]);
    await expect.element(list().getByText('Northwind Freight').first()).toBeVisible();
    // The same as from its posting, with none read.
    await expect.element(row(0).getByText(fitFrom('Software Engineer 1'))).toBeInTheDocument();
    // Its files are read once, as there's nothing newer. None is new on a first look at them.
    expect(reads).toBe(1);
    expect(list().getByText('New', { exact: true }).elements()).toHaveLength(1);
    await expect.element(row(1).getByText('New', { exact: true })).toBeVisible();
  });

  it('lists none before they’ve chosen a country', async () => {
    await kept(2000, { SE: [job('1')] });
    show();
    await expect
      .element(page.getByText('Your first jobs land here after the next read.'))
      .toBeVisible();
    // So they've not looked at it either: the first they choose won't all be new.
    expect(await settings.get('boardSeenAt')).toBe(0);
  });

  it('shows the jobs in a country they’ve just chosen at once, as its file comes', async () => {
    const places = { SE: [job('1')], DE: [job('2')], NO: [job('3')] };
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, places, ['SE']);
    show();
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();

    await settings.set('boardPlaces', ['SE', 'DE']);
    await kept(2000, places, ['SE', 'DE']);
    await expect.element(page.getByText('2 jobs')).toBeVisible();
    await settings.set('boardPlaces', ['DE']);
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    await expect.poll(titles).toEqual(['Software Engineer 2']);

    // One chosen in another's place, whose file is on its way: looked for again once it's come.
    reads = 0;
    await settings.set('boardPlaces', ['NO']);
    await expect
      .element(page.getByText('Your first jobs land here after the next read.'))
      .toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(reads).toBe(1);
    await kept(2000, places, ['NO']);
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    await expect.poll(titles).toEqual(['Software Engineer 3']);
  });

  it('keeps what a refresh brings until they ask for it, then says which are new', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('2')] });
    history.replaceState(null, '', '#/jobs?order=newest');
    show();
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    // A first look, so all of them came at once and none is news.
    expect(await settings.get('boardSeenAt')).toBe(2000);
    root?.unmount();

    show();
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    const fresh = job('1', { foundAt: 2500 });
    await kept(3000, { SE: [fresh, job('2')] });
    const ways = page.getByRole('button', { name: 'Show 1 new job' });
    await expect.element(ways).toBeVisible();
    await expect.poll(titles).toEqual(['Software Engineer 2']);

    await ways.click();
    await expect.element(page.getByText('2 jobs')).toBeVisible();
    await expect.element(row(0).getByText('New', { exact: true })).toBeVisible();
    expect(row(1).getByText('New', { exact: true }).elements()).toEqual([]);
    await expect.element(ways).not.toBeInTheDocument();
    expect(await settings.get('boardSeenAt')).toBe(3000);

    // The next that comes joins it: both came since their last visit.
    await kept(4000, { SE: [job('0', { foundAt: 3500 }), fresh, job('2')] });
    await ways.click();
    await expect.element(page.getByText('3 jobs')).toBeVisible();
    expect(list().getByText('New', { exact: true }).elements()).toHaveLength(2);
  });

  it('has one they’ve kept once, in its place, and no news of the feed', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1'), job('2')] });
    await keepFirst();
    const { createdAt } = await fromFeed(NOW - 3 * HOUR);
    history.replaceState(null, '', '#/jobs?order=newest');
    show();

    await expect.element(page.getByText('3 jobs')).toBeVisible();
    await expect
      .poll(titles)
      .toEqual(['Software Engineer 1', 'Software Engineer 2', 'Fleet Planner']);
    expect(row(0).getByText('New', { exact: true }).elements()).toEqual([]);
    // The feed was looked at up to its own last one, posted before it.
    expect(lookedAt).toBe(createdAt);
  });

  it('leaves one that’s closed out of the list, and still opens it at its address', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1'), job('2')] });
    const { id } = await keepFirst();

    await kept(3000, { SE: [job('2')] });
    history.replaceState(null, '', `#/jobs/${encodeURIComponent(id)}`);
    show();
    await expect.element(page.getByRole('heading', { name: 'Software Engineer 1' })).toBeVisible();
    location.hash = '#/jobs';
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    await expect.poll(titles).toEqual(['Software Engineer 2']);
  });

  it('lists the feed’s where a place’s file can’t be read', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1')] });
    await db.board.put({ name: 'SE-2000', bytes: new Uint8Array([1, 2, 3]) });
    await fromFeed(NOW);
    show();
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    await expect.poll(titles).toEqual(['Fleet Planner']);

    // What a refresh brings still waits for their word.
    await kept(3000, { SE: [job('1')], EU: [job('2')] });
    await db.board.put({ name: 'SE-3000', bytes: new Uint8Array([1, 2, 3]) });
    await expect.element(page.getByRole('button', { name: 'Show 1 new job' })).toBeVisible();
    expect(titles()).toEqual(['Fleet Planner']);
  });
});

describe('jobBoard', () => {
  it('says what the jobs as they were read ask for, while a refresh’s are counted', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1'), job('2')] });
    const board = jobBoard(db, settings);
    const { jobs } = await board.read([]);
    const [first] = jobs.map(({ id }) => id);

    await kept(3000, { SE: [job('2'), job('3'), job('4')] });
    expect(await board.newBeside(new Set(jobs.map(({ id }) => id)))).toBe(2);
    expect(board.asks(first ?? '')).toEqual(job('1').asks);
    await board.read([]);
    expect(board.asks(first ?? '')).toBeUndefined();
  });
});
