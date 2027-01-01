import { Dexie } from 'dexie';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { inApi } from '../../boards/startup-jobs.fixture';
import type { BoardComing } from '../../job-board/coming';
import type { BoardEmployer, BoardJob, Region } from '../../job-board/job';
import { shelvesHere } from '../../job-board/kept-shelves';
import { keepBoard } from '../../job-board/kept-shelves.fixture';
import { isOnBoard } from '../../job-board/listed';
import { EVERYWHERE, NOWHERE_SAID } from '../../job-board/places';
import { FORM } from '../../job-board/kept-table';
import { type Part, SHELF_INDEX, tableFile } from '../../job-board/shelf-index';
import { SEVERAL, shelfOf, shelfOfCountry } from '../../job-board/shelves';
import { asksOf } from '../../jobs/fit/asks';
import { STARTUP_JOBS, STARTUP_JOBS_CHANGED } from '../../job-board/startup-jobs';
import { languagesOf } from '../../jobs/fit/against';
import { fitter } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import { JobsRepository } from '../../jobs/jobs-repository';
import { setLogSink } from '../../lib/logger';
import { Profile } from '../../profiles/profile';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { sayPressed } from '../router';
import { jobBoard, type JobBoard } from './job-board';
import { backOnline, goOnline } from '../../ui/components/offline.fixture';
import { JobsPage } from './JobsPage';
import { employerLookUp } from './look-for';
import { jobsReader, type ReadBoard } from './read-jobs';
import { shelfReader } from './shelf-reader';
import type { PostingsOf } from './fit-scores';

/* The job board's jobs on the Jobs page (DESIGN 7), from files as the background keeps them. */

const HOUR = 3_600_000;
/** Now, to the hour, as a file says when its jobs were posted. */
const NOW = Math.floor(Date.now() / HOUR) * HOUR;
const NORTHWIND = { board: 'lever', name: 'northwind', company: 'Northwind Freight' } as const;
const POSTING = 'https://api.lever.co/v0/postings/northwind/';

/** What each job's posting says it asks for, as its employer's board has it and as it's read. */
const POSTED = {
  description: '<div>We sail every night.</div>',
  lists: [{ text: 'Requirements', content: '<div>Tidal modelling</div><div>Route planning</div>' }],
};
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

const fitAgainst = (profile: Profile) =>
  fitter({ profile, now: new Date(NOW) }) ?? (() => undefined);
const fitOf = fitAgainst(PROFILE);
/** A job's fit as it's worked out from its posting. */
const fitFrom = (title: string) => {
  const asks = asksOf({ title, company: NORTHWIND.company, place: '' }, PARTS);
  return `Fit ${String(asks && fitOf(asks)?.score)} of 100`;
};

/** Where a job is that doesn't say, unless it's filed under another place (`placed`). */
const IN_SWEDEN = ['SE'];
const job = (id: string, over: Partial<BoardJob> = {}): BoardJob => {
  const title = over.title ?? `Software Engineer ${id}`;
  const asks = asksOf({ title, company: NORTHWIND.company, place: '' }, PARTS);
  return {
    job: id,
    title,
    places: ['Ystad, Sweden'],
    countries: IN_SWEDEN,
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
const NONE_SENT = new Set<string>();

let db: AppDb;
let settings: SettingsRepository;
let root: Root | undefined;
/**
 * Each posting an employer's board answers with, by its address, as data or as a page: none is a
 * board that can't.
 */
let postings: Map<string, unknown>;
/** What the boards were asked for. */
let asked: string[];
/** The sites the browser was asked for, and what it says. */
let allowed: string[];
let browserSays: () => Promise<boolean>;
/** The key each was asked with, where it takes one. */
let keys: (string | null)[];
/** Their key for Startup Jobs. */
let startupJobsKey: string | undefined;
/** Whether the browser lets fillfree into every site, and what it says where it's asked to. */
let isInEverySite: boolean;
let asksForEverySite: () => Promise<boolean>;
/** What a board's answer waits for. */
let held: Promise<void> | undefined;
/** How often the page read the job board, and up to when it said the feed was looked at. */
let reads: number;
let lookedAt: number | undefined;
/** What comes of asking the background for the files. */
let came: () => Promise<boolean>;
/** How far it says they've come, and who's told. */
let isTold: BoardComing | undefined;
const listeners = new Set<() => void>();
const coming: JobBoard['coming'] = {
  subscribe: (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  value: () => isTold,
};
/** Has the background say how much of each shelf's jobs is here. */
const tell = (shelves: Record<string, [jobs: number, share: number]>, fit = 0) => {
  const each = Object.entries(shelves).map(([shelf, [jobs, share]]) => ({ shelf, jobs, share }));
  isTold = { jobs: 9, share: Math.min(...each.map(({ share }) => share)), fit, shelves: each };
  for (const listener of listeners) listener();
};
/** How many rows hold the list's place. */
const rowsHeld = () => document.querySelectorAll('[class*="skeletonRow"]').length;
/** How often it was asked, and whose jobs they are. */
let asks: number;
let inUse: Profile | undefined;
/** The country they live in, by its code. */
let home: string | undefined;
/** Whose jobs the files hold, with any licence it has to sponsor a visa. */
let employer: BoardEmployer;
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  settings = new SettingsRepository(db);
  postings = new Map();
  allowed = [];
  browserSays = () => Promise.resolve(true);
  asked = [];
  keys = [];
  startupJobsKey = undefined;
  isInEverySite = false;
  asksForEverySite = () => Promise.resolve((isInEverySite = true));
  held = undefined;
  reads = 0;
  lookedAt = undefined;
  came = () => Promise.reject(new Error('No background here.'));
  isTold = undefined;
  asks = 0;
  inUse = PROFILE;
  home = undefined;
  employer = NORTHWIND;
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

/** Where a job is, by the place it's filed under where it doesn't say: a country, or a part of the world. */
const placed = (place: string, each: BoardJob): BoardJob => {
  if (each.countries !== IN_SWEDEN || place === EVERYWHERE) return each;
  const isCountry = /^[A-Z]{2}$/.test(place) && place !== 'EU';
  return {
    ...each,
    countries: isCountry ? [place] : [],
    regions: isCountry || place === NOWHERE_SAID ? [] : [place as Region],
  };
};

/**
 * Keeps the board as a run left it, as the background does: how many jobs each place has, and the
 * shelves with those jobs, or only the ones for the places that have come.
 */
async function kept(
  at: number,
  places: Record<string, BoardJob[]>,
  come: readonly string[] = Object.keys(places),
  /** Whether the shelf of the jobs open to several countries hasn't come. */
  { lacksSeveral = false } = {},
) {
  const counts = Object.entries(places).map(([place, { length: jobs }]) => [place, jobs] as const);
  await db.board.put({
    ...{ name: 'jobs by place', at, jobs: 9, places: Object.fromEntries(counts) },
  });
  const shelfAt = (place: string) => (/^[A-Z]{2}$/.test(place) ? shelfOfCountry(place) : SEVERAL);
  const shelves = new Map<string, BoardJob[]>(come.map((place) => [shelfAt(place), []]));
  if (come.length > 0 && !lacksSeveral) shelves.set(SEVERAL, []);
  for (const place of come) {
    for (const each of places[place] ?? []) {
      const its = placed(place, each);
      const shelf = shelfOf(its);
      shelves.set(shelf, [...(shelves.get(shelf) ?? []), its]);
    }
  }
  const all = new Set([...Object.keys(places).map(shelfAt), SEVERAL]);
  const coming = [...all].filter((shelf) => !shelves.has(shelf));
  const before = (await shelvesHere(db))?.at ?? 0;
  await keepBoard(
    db,
    Object.fromEntries([...shelves].map(([shelf, jobs]) => [shelf, [{ employer, jobs }]])),
    { at: coming.length === 0 ? at : before, name: String(at), coming },
  );
}

/** Keeps Startup Jobs' jobs as the background read them, by the time any last changed. */
async function keptThere(changedAt: number, jobs: BoardJob[], { refused = false } = {}) {
  const employer = { name: 'kelpline-ports', company: 'Kelpline Ports' };
  await db.transaction('rw', db.board, db.startupJobs, async () => {
    await db.startupJobs.bulkPut(
      jobs.map((each) => ({ id: each.job.replace(/\D/g, ''), employer, job: each, readAt: NOW })),
    );
    await db.board.bulkPut([
      { name: STARTUP_JOBS, read: {}, refused },
      { name: STARTUP_JOBS_CHANGED, changedAt },
    ]);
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

/** The first job, as the feed keeps it from another board. */
const keepSame = () =>
  new JobsRepository(db).keep({
    source: 'remote-ok',
    sourceId: '9',
    title: 'Software Engineer 1',
    company: 'Northwind Freight',
    place: 'Ystad, Sweden',
    listing: 'https://remoteok.com/remote-jobs/9',
  });

/** The jobs listed with these kept ones, the newest first. */
async function listedWith(kept: Job[]) {
  const here = await jobsReader({
    ...{ jobs: () => Promise.resolve(kept), board: beside() },
    postings: () => Promise.resolve([]),
  })({ since: 0 });
  const newest = { search: {}, order: 'newest' as const, page: 1, size: 25, sent: NONE_SENT };
  const { rows = [] } = await here.page(newest);
  return rows.map(({ job }) => job);
}

/** Keeps the newest job on the board, as it is once it's opened. */
async function keepFirst() {
  const [first] = await listedWith([]);
  if (first === undefined || !isOnBoard(first)) throw new Error('None is listed.');
  return new JobsRepository(db).keepFromBoard(first);
}

const send: typeof fetch = async (input, init) => {
  const address = input instanceof Request ? input.url : input.toString();
  asked.push(address);
  keys.push(new Headers(init?.headers).get('authorization'));
  await held;
  const answer = postings.get(address);
  if (answer === undefined) return new Response(null, { status: 404 });
  return typeof answer === 'string' ? new Response(answer) : Response.json(answer);
};

/** Puts the board's jobs beside the kept ones, as the page has it done. */
const beside = () => shelfReader({ db, settings, profile: () => Promise.resolve(inUse) });

const boardHere = () =>
  jobBoard(db, settings, {
    ask: () => {
      asks += 1;
      return came();
    },
    coming,
    startupJobsKey: () => Promise.resolve(startupJobsKey),
    everySite: { isAllowed: () => Promise.resolve(isInEverySite), allow: () => asksForEverySite() },
    send,
  });

function show({ read = beside(), ...over }: Partial<JobBoard & { read: ReadBoard }> = {}) {
  const jobs = new JobsRepository(db);
  const board = boardHere();
  const postings: PostingsOf = (ids) => db.postings.bulkGet([...ids]);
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
          read: jobsReader({
            jobs: () => jobs.newestFirst(),
            board: (...asked) => {
              reads += 1;
              return read(...asked);
            },
            postings,
          }),
          jobBoard: { ...board, ...over },
          seenAt: () => settings.get('feedSeenAt'),
          fresh: {
            ...nothing,
            count: () => 0,
            seen: (at) => {
              lookedAt = at;
            },
          },
          lookUp: (each) => Promise.resolve(each),
          lookFor: employerLookUp({ db, settings, send }),
          allowSite: (domain) => {
            allowed.push(domain);
            return browserSays();
          },
          queued: { ...nothing, value: () => NONE_QUEUED },
          queueing: {
            add: () => Promise.reject(new Error()),
            takeOut: () => Promise.reject(new Error()),
          },
          searches: { saved: { ...nothing, value: () => NONE_SAVED } } as never,
          fitAgainst: () => {
            const profile = inUse ?? PROFILE;
            return Promise.resolve({
              of: fitAgainst(profile),
              speaks: [...languagesOf(profile)],
              against: { profile, now: new Date(NOW) },
            });
          },
          homeCountry: () => Promise.resolve(home),
          postings,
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

const open = (title: string) => list().getByRole('link', { name: title, exact: true }).click();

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

    // One from the feed has the posting the feed kept, and no board is asked for it.
    await open('Fleet Planner');
    await expect
      .element(page.getByText('Its board gave only the title, so there’s no fit to work out.'))
      .toBeVisible();
    expect(asked).toEqual([]);
  });

  it('lists every country’s jobs but one’s, and has them back with it', async () => {
    await settings.set('boardPlaces', ['everywhere', 'but:DE']);
    const inBoth = { countries: ['DE', 'SE'] };
    const all = [job('1'), job('2', { countries: ['DE'] }), job('3', inBoth)];
    await kept(2000, { everywhere: all, SE: [job('1')], DE: [job('2')] });
    history.replaceState(null, '', '#/jobs?order=newest');
    show();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 3']);
    const where = page.getByRole('button', { name: 'all countries but Germany' });
    await expect.element(where).toBeVisible();

    await where.click();
    await page.getByRole('option', { name: /^Germany/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.element(page.getByRole('button', { name: 'all countries' })).toBeVisible();
    await expect.poll(titles).toHaveLength(3);
    // Its fit too, from the same file.
    await expect.element(row(1).getByText(fitFrom('Software Engineer 2'))).toBeInTheDocument();
    expect(await settings.get('boardPlaces')).toEqual(['everywhere']);
  });

  it('finds the jobs in one left out of every country for a search that names it', async () => {
    await settings.set('boardPlaces', ['everywhere', 'but:DE', 'but:FR']);
    const inKiel = { places: ['Kiel'], countries: ['DE'] };
    await kept(2000, { everywhere: [job('1'), job('2', inKiel)], DE: [job('2', inKiel)] });
    show();
    await expect.poll(titles).toEqual(['Software Engineer 1']);
    await page.getByRole('textbox', { name: 'Where' }).fill('Germany');
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    expect(await settings.get('boardPlaces')).toEqual(['everywhere', 'but:DE', 'but:FR']);
  });

  it('says where they’re getting the jobs in every country but one', async () => {
    await settings.set('boardPlaces', ['everywhere', 'but:DE']);
    came = () => new Promise(() => undefined);
    await kept(2000, { everywhere: [job('1')], DE: [] }, []);
    await fromFeed(NOW);
    tell({ SE: [2000, 0.5], DE: [900, 0.5], others: [1000, 1] });
    show();
    await expect.element(page.getByText('2,000 jobs and counting.')).toBeVisible();
  });

  it('finds a country’s jobs by its name where they say only a town, one opened among them', async () => {
    await settings.set('boardPlaces', ['SE', 'DE']);
    const inYstad = { places: ['Ystad'] };
    const inKiel = { places: ['Kiel'], countries: ['DE'] };
    await kept(2000, { SE: [job('1', inYstad), job('2', inYstad)], DE: [job('3', inKiel)] });
    await keepFirst();
    history.replaceState(null, '', '#/jobs?where=sweden&order=newest');
    show();

    await expect.element(page.getByText('2 of 3 jobs')).toBeVisible();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 2']);
  });

  it('finds the jobs that sponsor a visa or help with moving, saying how many do, one kept among them', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, {
      SE: [
        job('1', { visa: 'yes' }),
        job('2', { relocation: true }),
        job('3', { visa: 'no' }),
        job('4'),
      ],
    });
    await keepFirst();
    history.replaceState(null, '', '#/jobs?order=newest');
    show();
    await open('Software Engineer 1');
    await page.getByRole('link', { name: 'Back to jobs' }).click();

    const filters = page.getByRole('group', { name: 'Filters' });
    await filters.getByRole('button', { name: /Visa and moving/ }).click();
    const choices = page.getByRole('listbox');
    await expect
      .element(choices)
      .toHaveAccessibleDescription(
        'As each posting says, and most don’t. “Could” adds employers on the UK’s and the Netherlands’ registers of licensed sponsors.',
      );
    const each = () =>
      choices
        .getByRole('option')
        .all()
        .map((one) => one.element().textContent);
    expect(each()).toEqual([
      'Any job',
      'Sponsors a visa (1)',
      'Could sponsor a visa (1)',
      'Helps with moving (1)',
      'Sponsors or helps (2)',
      'Doesn’t rule out a visa (3)',
    ]);
    await page.getByRole('option', { name: /Sponsors or helps/ }).click();
    await expect.element(filters.getByRole('button', { name: /Visa or moving/ })).toBeVisible();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 2']);
    expect(location.hash).toBe('#/jobs?moving=either&order=newest');
  });

  it('finds the jobs in a language they speak, saying how many are, and offers it where one asks', async () => {
    const asking = (id: string, ...languages: string[]) => {
      const { asks, ...rest } = job(id);
      return { ...rest, ...(asks && { asks: { ...asks, languages } }) };
    };
    inUse = Profile.parse({ ...PROFILE, languages: [{ id: 'n', name: 'Norsk' }] });
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, {
      SE: [
        asking('1'),
        asking('2', 'German'),
        asking('3', 'Norwegian'),
        { ...asking('4'), visa: 'no' },
      ],
    });
    // One the feed kept, which says it in its posting alone.
    const { id: jobId } = await fromFeed(NOW);
    await db.postings.put({
      jobId,
      from: 'lever|harbour-ferries/9',
      stamp: '0'.repeat(64),
      parts: [{ headings: ['Requirements'], lines: ['Route planning', 'Fluent German'] }],
    });
    history.replaceState(null, '', '#/jobs?order=newest');
    show();

    await expect.element(row(0).getByText('Asks for German')).toBeVisible();
    const filters = page.getByRole('group', { name: 'Filters' });
    const names = () =>
      filters
        .getByRole('button')
        .all()
        .map((one) => one.element().textContent);
    await expect
      .poll(names)
      .toEqual([
        'Way of working',
        'Level',
        'Visa and moving',
        'Language',
        'Pay',
        'Posted',
        'Found on',
      ]);
    await filters.getByRole('button', { name: /Language/ }).click();
    const choices = page.getByRole('listbox');
    await expect
      .element(choices)
      .toHaveAccessibleDescription(
        'As each posting says. One written in another language counts as asking for it.',
      );
    expect(
      choices
        .getByRole('option')
        .all()
        .map((one) => one.element().textContent),
    ).toEqual(['Any language', 'Only English (2)', 'English or Norwegian (3)']);
    await page.getByRole('option', { name: /Norwegian/ }).click();
    await expect
      .element(filters.getByRole('button', { name: /English or Norwegian/ }))
      .toBeVisible();
    await expect
      .poll(titles)
      .toEqual(['Software Engineer 1', 'Software Engineer 3', 'Software Engineer 4']);
    expect(location.hash).toBe('#/jobs?language=English&language=Norwegian&order=newest');
  });

  it('keeps a search’s own languages where they’re no longer theirs, and offers none where no job asks', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1')] });
    history.replaceState(null, '', '#/jobs?language=Danish');
    show();

    const filters = page.getByRole('group', { name: 'Filters' });
    await filters.getByRole('button', { name: /English or Danish/ }).click();
    await page.getByRole('option', { name: 'Any language' }).click();
    await expect
      .element(filters.getByRole('button', { name: /anguage|Danish/ }))
      .not.toBeInTheDocument();
  });

  it('finds the remote jobs open to where they live, its own too where it isn’t chosen', async () => {
    home = 'DE';
    await settings.set('boardPlaces', ['SE']);
    const remote = (countries: string[]) => ({ countries, places: ['Remote'], remote: true });
    await kept(2000, {
      SE: [job('1', remote(['SE'])), job('2')],
      DE: [job('3', remote(['DE']))],
      europe: [job('4', { ...remote([]), regions: ['europe'] })],
      unsaid: [job('5', remote([]))],
    });
    history.replaceState(null, '', '#/jobs?order=newest');
    show();
    await expect.poll(titles).toHaveLength(3);

    const filters = page.getByRole('group', { name: 'Filters' });
    const ways = () => filters.getByRole('button').first();
    await ways().click();
    const choices = page.getByRole('listbox');
    await expect
      .element(choices)
      .toHaveAccessibleDescription('Jobs that don’t say where from are only under “Remote”.');
    await expect
      .poll(() =>
        choices
          .getByRole('option')
          .elements()
          .map((each) => each.textContent),
      )
      .toEqual(['Any way of working', 'Remote', 'Remote from Germany', 'Hybrid', 'On site']);
    await page.getByRole('option', { name: 'Remote from Germany' }).click();

    await expect.poll(titles).toEqual(['Software Engineer 3', 'Software Engineer 4']);
    expect(location.hash).toBe('#/jobs?work=remote&from=DE&order=newest');
    await expect.element(ways()).toHaveTextContent('Remote from Germany');
    await expect.element(page.getByText('2 of 5 jobs', { exact: true }).first()).toBeVisible();

    // Another way of working isn't from anywhere, so it's of the countries they look in.
    await ways().click();
    await page.getByRole('option', { name: 'Remote', exact: true }).click();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 4']);
    expect(location.hash).toBe('#/jobs?work=remote&order=newest');
  });

  it('offers remote from no country where they’ve said none, and from the one an address names', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1')] });
    show();
    await expect.poll(titles).toHaveLength(1);
    const ways = () => page.getByRole('group', { name: 'Filters' }).getByRole('button').first();
    await ways().click();
    const choices = page.getByRole('listbox');
    await expect.element(choices.getByRole('option', { name: 'Hybrid' })).toBeVisible();
    expect(choices.getByRole('option', { name: /from/ }).elements()).toHaveLength(0);
    await expect.element(choices).not.toHaveAccessibleDescription();
    root?.unmount();

    home = 'DE';
    history.replaceState(null, '', '#/jobs?work=remote&from=NO');
    show();
    await expect.element(ways()).toHaveTextContent('Remote from Norway');
    await ways().click();
    await expect.element(page.getByRole('option', { name: 'Remote from Germany' })).toBeVisible();
    await expect
      .element(page.getByRole('option', { name: 'Remote from Norway' }))
      .toHaveAttribute('aria-selected', 'true');
  });

  it('says on a row and its page what its posting does of a visa and moving, checked where it offers any', async () => {
    await settings.set('boardPlaces', ['SE', 'DE']);
    await settings.set('workIn', ['SE']);
    const inKiel = { places: ['Kiel'], countries: ['DE'] };
    await kept(2000, {
      SE: [job('1', { visa: 'yes', relocation: true }), job('2', { visa: 'no' })],
      DE: [job('3', { ...inKiel, visa: 'no' }), job('4', inKiel)],
    });
    history.replaceState(null, '', '#/jobs?order=newest');
    show();

    await expect.element(row(3)).toBeVisible();
    const said = (at: number) => row(at).getByText(/visa/).elements();
    const check = (at: number) => said(at)[0]?.closest('p')?.querySelector('svg');
    expect(said(0).map(({ textContent }) => textContent)).toEqual([
      'Sponsors a visa, helps with moving',
    ]);
    expect(check(0)).not.toBeNull();
    // They can work in Sweden, so it's no matter to them; its own page says it.
    expect(said(1)).toEqual([]);
    expect(said(2).map(({ textContent }) => textContent)).toEqual(['Doesn’t sponsor a visa']);
    expect(check(2)).toBeNull();
    expect(said(3)).toEqual([]);

    await open('Software Engineer 2');
    await expect
      .element(page.getByRole('article').getByText(/Doesn’t sponsor a visa/))
      .toMatchTextContent(/^Posted today.*Doesn’t sponsor a visa$/);
  });

  it('says on a row the language it asks for that isn’t theirs, after what speaks for it', async () => {
    const asking = (id: string, languages: string[], over: Partial<BoardJob> = {}) => {
      const { asks, ...rest } = job(id, over);
      return { ...rest, ...(asks && { asks: { ...asks, languages } }) };
    };
    inUse = Profile.parse({ ...PROFILE, languages: [{ id: 'n', name: 'Norsk' }] });
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, {
      SE: [
        asking('1', []),
        asking('2', ['German']),
        asking('3', ['German', 'Danish'], { visa: 'yes' }),
        asking('4', ['Norwegian']),
      ],
    });
    history.replaceState(null, '', '#/jobs?order=newest');
    show();

    await expect.element(row(3)).toBeVisible();
    await expect.element(row(1).getByText('Asks for German', { exact: true })).toBeVisible();
    const said = (at: number) =>
      row(at)
        .getByText(/Sponsors|Asks for/)
        .elements();
    expect(said(2)[0]?.closest('p')?.textContent).toMatch(/^Sponsors a visa\s·\sAsks for German$/);
    // One that asks for none, and one in a language of theirs.
    expect(said(0)).toEqual([]);
    expect(said(3)).toEqual([]);
  });

  it('says to someone who’d need a visa that a licensed employer could sponsor one, and on whose register it is', async () => {
    await settings.set('boardPlaces', ['GB']);
    await settings.set('workIn', ['SE']);
    employer = { ...NORTHWIND, licensed: { GB: 'Northwind Freight UK Ltd', NL: 'Northwind B.V.' } };
    const inBoth = { countries: ['GB', 'NL'] };
    const inHull = { places: ['Hull'], countries: ['GB'] };
    await kept(2000, {
      GB: [
        job('1', inHull),
        job('2', { ...inHull, visa: 'yes' }),
        job('3', { ...inHull, visa: 'no' }),
        job('4', inBoth),
      ],
    });
    history.replaceState(null, '', '#/jobs?order=newest');
    show();

    await expect.element(row(3)).toBeVisible();
    const said = (at: number) =>
      row(at)
        .getByText(/visa/)
        .elements()
        .map(({ textContent }) => textContent);
    expect([0, 1, 2, 3].map(said)).toEqual([
      ['Could sponsor a visa'],
      ['Sponsors a visa'],
      ['Doesn’t sponsor a visa'],
      ['Could sponsor a visa'],
    ]);
    // It's no promise, so it has no check.
    expect(row(0).getByText(/visa/).element().closest('p')?.querySelector('svg')).toBeNull();

    const article = page.getByRole('article');
    const register = article.getByText(/^Could sponsor a visa: /);
    await open('Software Engineer 1');
    await expect
      .element(register)
      .toMatchTextContent(
        /^Could sponsor a visa: it’s on the UK’s register of licensed sponsors as “Northwind Freight UK Ltd”\. The posting doesn’t say if it will\.$/,
      );
    await expect
      .element(article.getByRole('link', { name: 'the UK’s register of licensed sponsors' }))
      .toHaveAttribute(
        'href',
        'https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers',
      );
    // Its posting says already.
    await page.getByRole('link', { name: 'Back to jobs' }).click();
    await open('Software Engineer 2');
    await expect.element(article.getByText(/Posted.*Sponsors a visa/)).toBeVisible();
    await expect.element(register).not.toBeInTheDocument();

    await page.getByRole('link', { name: 'Back to jobs' }).click();
    await open('Software Engineer 4');
    await expect
      .element(register)
      .toMatchTextContent(
        /it’s on the UK’s register of licensed sponsors as “Northwind Freight UK Ltd” and the Netherlands’ register of recognised sponsors as “Northwind B\.V\.”\. The/,
      );
  });

  it('says it beside the list too, and on the page alone where it isn’t known if they’d need one', async () => {
    await settings.set('boardPlaces', ['GB']);
    employer = { ...NORTHWIND, licensed: { GB: 'Northwind Freight UK Ltd' } };
    await kept(2000, { GB: [job('1', { places: ['Hull'], countries: ['GB'] })] });
    await page.viewport(1_600, 900);
    try {
      show();
      await open('Software Engineer 1');
      const beside = page.getByRole('article', { name: 'Software Engineer 1' });
      await expect.element(beside.getByText(/^Could sponsor a visa: /)).toBeVisible();
      expect(row(0).getByText(/visa/).elements()).toEqual([]);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('says nothing of a register to someone who can work there already', async () => {
    await settings.set('boardPlaces', ['GB']);
    await settings.set('workIn', ['GB']);
    employer = { ...NORTHWIND, licensed: { GB: 'Northwind Freight UK Ltd' } };
    await kept(2000, { GB: [job('1', { places: ['Hull'], countries: ['GB'] })] });
    show();

    await open('Software Engineer 1');
    await expect.element(page.getByRole('article').getByText(/Posted today/)).toBeVisible();
    expect(page.getByText(/register/).elements()).toEqual([]);
    expect(page.getByText(/could sponsor/i).elements()).toEqual([]);
  });

  it('finds the jobs whose employer could sponsor a visa, with those that say they do', async () => {
    await settings.set('boardPlaces', ['GB']);
    employer = { ...NORTHWIND, licensed: { GB: 'Northwind Freight UK Ltd' } };
    const inHull = { places: ['Hull'], countries: ['GB'] };
    await kept(2000, {
      GB: [
        job('1', inHull),
        job('2', { ...inHull, visa: 'yes' }),
        job('3', { ...inHull, visa: 'no' }),
        job('4', { places: ['Ystad'], countries: ['SE'] }),
      ],
    });
    history.replaceState(null, '', '#/jobs?order=newest');
    show();

    const filters = page.getByRole('group', { name: 'Filters' });
    await filters.getByRole('button', { name: /Visa and moving/ }).click();
    await page.getByRole('option', { name: 'Could sponsor a visa (2)' }).click();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 2']);
    await expect.element(filters.getByRole('button', { name: /Could sponsor/ })).toBeVisible();
    expect(location.hash).toBe('#/jobs?moving=could&order=newest');
  });

  it('offers no filter for visas and moving where no posting says, unless the address asks', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1')] });
    await keepFirst();
    show();
    const filters = page.getByRole('group', { name: 'Filters' });
    await expect.element(filters.getByRole('button', { name: /Level/ })).toBeVisible();
    await expect.element(filters.getByRole('button', { name: /Visa/ })).not.toBeInTheDocument();

    location.hash = '#/jobs?moving=sponsors';
    const set = filters.getByRole('button', { name: /Sponsors a visa/ });
    await expect.element(set).toBeVisible();
    await set.click();
    await page.getByRole('option', { name: 'Any job' }).click();
    await expect.poll(titles).toEqual(['Software Engineer 1']);
  });

  it('opens one with its posting from its employer’s board, and keeps it', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1'), job('2')] });
    postings.set(`${POSTING}1`, POSTED);
    show();
    await open('Software Engineer 1');

    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(location.hash).toBe('#/jobs/board%7Clever%7Cnorthwind%2F1');
    expect(await db.jobs.get('board|lever|northwind/1')).toMatchObject({
      title: 'Software Engineer 1',
      createdAt: NOW - HOUR,
    });
    expect(asked).toEqual([`${POSTING}1`]);
  });

  it('asks for an open one’s posting once, whatever else comes to the board', async () => {
    await settings.set('boardPlaces', ['SE', 'DE']);
    const places = { SE: [job('1')], DE: [job('4')] };
    await kept(2000, places, ['SE']);
    postings.set(`${POSTING}1`, POSTED);
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('We sail every night.')).toBeVisible();

    const before = reads;
    await kept(2000, places);
    await expect.poll(() => reads).toBeGreaterThan(before);
    await new Promise((settle) => setTimeout(settle, 200));
    expect(asked).toEqual([`${POSTING}1`]);
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
  });

  it('opens one on Himalayas with its posting from there, applied to by its link', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'himalayas', name: 'northwind', company: 'Northwind Freight' };
    await kept(2000, { SE: [job('1')] });
    const its = 'himalayas.app/jobs/api/companies/northwind/jobs/1';
    postings.set(`https://${its}`, { job: { description: '<p>We sail every night.</p>' } });
    show();
    await open('Software Engineer 1');

    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(asked).toEqual([`https://${its}`]);
    const listing = 'https://himalayas.app/companies/northwind/jobs/1?utm_source=api';
    expect(await db.jobs.get('board|himalayas|northwind/1')).toMatchObject({ listing });
    for (const name of ['Apply on Himalayas: Software Engineer 1', 'Himalayas (job board)']) {
      await expect.element(page.getByRole('link', { name })).toHaveAttribute('href', listing);
    }
    await expect.element(page.getByRole('button', { name: /queue/ })).not.toBeInTheDocument();
  });

  it('opens one on Work at a Startup with all its page there says, applied to by its link', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'work-at-a-startup', name: 'northwind', company: 'Northwind Freight' };
    await kept(2000, { SE: [job('1')] });
    const its = 'https://www.workatastartup.com/jobs/1';
    const drawnFrom = {
      job: { descriptionHtml: '<p>We sail every night.</p>', skills: ['Sonar'] },
      company: { hiringDescriptionHtml: '<p>We’re nine people and two boats.</p>' },
    };
    const data = JSON.stringify({ props: drawnFrom }).replaceAll('"', '&quot;');
    postings.set(its, `<div id="app" data-page="${data}"></div>`);
    show();
    await open('Software Engineer 1');

    for (const said of [
      'We sail every night.',
      'Skills and experience',
      'We’re nine people and two boats.',
    ]) {
      await expect.element(page.getByText(said, { exact: true })).toBeVisible();
    }
    expect(asked).toEqual([its]);
    expect(await db.jobs.get('board|work-at-a-startup|northwind/1')).toMatchObject({
      listing: its,
    });
    for (const name of ['Apply on Work at a Startup: Software Engineer 1', /^Work at a Startup$/]) {
      await expect.element(page.getByRole('link', { name })).toHaveAttribute('href', its);
    }
    await expect.element(page.getByRole('button', { name: /queue/ })).not.toBeInTheDocument();
  });

  it('lists one that’s on two boards under either, and keeps it with both', async () => {
    await settings.set('boardPlaces', ['SE']);
    const also = [{ board: 'work-at-a-startup' as const, name: 'freight', job: '4021' }];
    await kept(2000, { SE: [job('1'), job('2', { also })] });
    postings.set(`${POSTING}2`, POSTED);
    show();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 2']);
    // Its row names the board it's from, and the one they look on.
    await expect.element(row(1)).toMatchTextContent(/· via Lever(?! and)/);
    await page.getByRole('button', { name: /^Found on/ }).click();
    await page.getByRole('option', { name: /^Work at a Startup/ }).click();
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    const there = 'https://www.workatastartup.com/jobs/4021';
    const link = page.getByRole('link', { name: /^Work at a Startup$/ });
    await expect.element(link).toHaveAttribute('href', there);
    await expect.element(row(0)).toMatchTextContent(/· via Work at a Startup/);

    await open('Software Engineer 2');
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    // Its page names both. Its employer's own board has its words, and its form.
    await expect.element(page.getByText(/via\sLever and Work at a Startup/).first()).toBeVisible();
    await expect.element(link).toHaveAttribute('href', there);
    expect(asked).toEqual([`${POSTING}2`]);
    await expect
      .element(page.getByRole('link', { name: 'Apply: Software Engineer 2' }))
      .toHaveAttribute('href', 'https://jobs.lever.co/northwind/2/apply');
    expect(await db.jobs.get('board|lever|northwind/2')).toMatchObject({
      alsoOn: [{ source: 'work-at-a-startup', sourceId: 'freight/4021', listing: there }],
    });
  });

  it('opens one on the New Grad list with the way to its employer’s page, and no posting or fit', async () => {
    await settings.set('boardPlaces', ['US']);
    employer = { board: 'new-grad', name: 'northwind', company: 'Northwind Freight' };
    const { asks: _, ...alone } = job('1', { title: 'Software Engineer', countries: ['US'] });
    // Its name in the list's own links, and nothing of what it asks.
    await kept(2000, { US: [{ ...alone, job: '4k2' }] });
    show();
    await expect.element(row(0)).toMatchTextContent(/via the New Grad list/);
    const apply = page.getByRole('link', { name: 'Apply: Software Engineer' });
    await expect.element(apply).toHaveAttribute('href', 'https://go.vansh.nyc/4k2');
    await open('Software Engineer');

    await expect
      .element(
        page.getByText(
          'The list it’s on gives only the title, so there’s no fit to work out. The rest is on its page at Northwind Freight.',
        ),
      )
      .toBeVisible();
    expect(asked).toEqual([]);
    await expect.element(apply).toHaveAttribute('href', 'https://go.vansh.nyc/4k2');
    await expect
      .element(page.getByRole('link', { name: 'the New Grad list' }))
      .toHaveAttribute('href', 'https://github.com/vanshb03/New-Grad-2027');
    await expect.element(page.getByText(/opens its form/)).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: /queue/ })).not.toBeInTheDocument();
  });

  it('opens one on its employer’s own site with its fit, and the way to its posting there', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = {
      board: 'careers',
      name: 'careers.northwind.example',
      company: 'Northwind Freight',
    };
    await kept(2000, { SE: [{ ...job('1'), job: 'jobs/1' }] });
    show();
    const there = 'https://careers.northwind.example/jobs/1';
    await expect.element(row(0)).toMatchTextContent(/via careers\.northwind\.example/);
    const apply = page.getByRole('link', { name: 'Apply: Software Engineer 1' });
    await expect.element(apply).toHaveAttribute('href', there);
    await open('Software Engineer 1');

    await expect
      .element(page.getByText(fitFrom('Software Engineer 1')).first())
      .toBeInTheDocument();
    await expect
      .element(page.getByText(/^The whole posting is on its page at Northwind Freight\./))
      .toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Read it there' }))
      .toHaveAttribute('href', there);
    await expect.element(apply).toHaveAttribute('href', there);
    expect(asked).toEqual([]);
    await expect.element(page.getByText(/opens its form/)).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: /queue/ })).not.toBeInTheDocument();
  });

  it('opens one on a system many employers’ sites are on with its posting, or the way to it', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'careers', name: 'northwind.bamboohr.com', company: 'Northwind Freight' };
    await kept(2000, { SE: [{ ...job('1'), job: 'careers/1' }] });
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('fillfree couldn’t get this job’s posting.')).toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Read it there' }))
      .toHaveAttribute('href', 'https://northwind.bamboohr.com/careers/1');
    await expect
      .element(page.getByText(fitFrom('Software Engineer 1')).first())
      .toBeInTheDocument();
    const at = 'https://northwind.bamboohr.com/careers/1/detail';
    expect(asked).toEqual([at]);

    const description = '<p>We sail every night.</p>';
    postings.set(at, { result: { jobOpening: { jobOpeningStatus: 'Open', description } } });
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    await expect.element(page.getByRole('link', { name: 'Read it there' })).not.toBeInTheDocument();
    await expect.element(page.getByText(/The whole posting is on/)).not.toBeInTheDocument();
    // The button went with what it said, so the keyboard goes to the heading over it.
    await expect.element(page.getByRole('heading', { name: 'What fits' })).toHaveFocus();
  });

  it('shows the posting of one on its employer’s own site here once they allow it', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'careers', name: 'jobs.northwind.example', company: 'Northwind Freight' };
    const [first, second] = ['jobs/1', 'jobs/2'];
    await kept(2000, {
      SE: [
        { ...job('1'), job: first },
        { ...job('2'), job: second },
      ],
    });
    for (const [at, name] of [
      [first, 'Software Engineer 1'],
      [second, 'Software Engineer 2'],
    ] as const) {
      const words = `<p>We sail every night as ${at}, and mend the boats by day.</p>`.repeat(5);
      postings.set(`https://jobs.northwind.example/${at}`, `<h1>${name}</h1>${words}`);
    }
    asksForEverySite = () => Promise.resolve(false);
    show();
    await open('Software Engineer 1');
    const showIt = page.getByRole('button', { name: 'Show it here' });
    await expect.element(showIt).toHaveAccessibleDescription(/asks once, about all websites/);
    showIt.element().focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByText(/^You didn’t allow it\./)).toBeVisible();
    await expect.element(showIt).toHaveFocus();
    expect(asked).toEqual([]);

    // What it said of a no goes as the browser asks again, so that a second one is said too.
    const saidNo = page.getByText(/^You didn’t allow it/);
    const answers = Promise.withResolvers<boolean>();
    asksForEverySite = () => answers.promise;
    await userEvent.keyboard('{Enter}');
    await expect.element(saidNo).not.toBeInTheDocument();
    answers.resolve(false);
    await expect.element(saidNo).toBeVisible();

    asksForEverySite = () => Promise.reject(new Error('This function must be called in a press.'));
    await userEvent.keyboard('{Enter}');
    await expect
      .element(page.getByText(/^fillfree couldn’t ask your browser for every website\./))
      .toBeVisible();
    await expect.element(saidNo).not.toBeInTheDocument();
    await expectReportIt('E503', 'jobs');

    asksForEverySite = () => Promise.resolve((isInEverySite = true));
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByText(/every night as jobs\/1/).first()).toBeVisible();
    await expect.element(showIt).not.toBeInTheDocument();
    // The job's title has the keyboard, as it did once the job was opened.
    await expect
      .element(page.getByRole('heading', { name: 'Software Engineer 1', exact: true }))
      .toHaveFocus();

    // The next one opens with its own, and nothing to press.
    await page.getByRole('link', { name: 'Back to jobs' }).click();
    await open('Software Engineer 2');
    await expect.element(page.getByText(/every night as jobs\/2/).first()).toBeVisible();
    await expect.element(showIt).not.toBeInTheDocument();
  });

  it('offers to only where a yes would bring it, and gives the way there where it wouldn’t', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'careers', name: 'jobs.northwind.example', company: 'Northwind Freight' };
    await kept(2000, {
      SE: [
        { ...job('1'), job: 'jobs/1' },
        { ...job('2'), job: 'jobs/2' },
      ],
    });
    // One whose page was read, and had nothing to say.
    await db.postings.put({
      jobId: 'board|careers|jobs.northwind.example/jobs/2',
      from: 'careers|jobs.northwind.example/jobs/2',
      stamp: '0'.repeat(64),
      parts: [],
    });
    // One the feed kept, which was on its employer's site too and has gone from the board.
    const planner = { title: 'Fleet Planner', company: 'Northwind Freight' };
    for (const listing of [
      { source: 'remote-ok', sourceId: '9', listing: 'https://remoteok.com/remote-jobs/9' },
      {
        source: 'careers',
        sourceId: 'jobs.northwind.example/jobs/9',
        listing: 'https://jobs.northwind.example/jobs/9',
      },
    ]) {
      await new JobsRepository(db).keep({ ...planner, ...listing });
    }
    show();
    const showIt = page.getByRole('button', { name: 'Show it here' });
    const readIt = page.getByRole('link', { name: 'Read it there' });
    for (const [title, at] of [
      ['Software Engineer 2', 'jobs/2'],
      ['Fleet Planner', 'jobs/9'],
    ] as const) {
      await open(title);
      await expect.element(readIt).toHaveAttribute('href', `https://jobs.northwind.example/${at}`);
      await expect
        .element(
          page.getByText('The whole posting is on its page at Northwind Freight.', { exact: true }),
        )
        .toBeVisible();
      // What the board's asked for would have come by now.
      await new Promise((resolve) => setTimeout(resolve, 200));
      await expect.element(showIt).not.toBeInTheDocument();
      await page.getByRole('link', { name: 'Back to jobs' }).click();
    }
    await open('Software Engineer 1');
    await expect.element(showIt).toBeVisible();
    expect(asked).toEqual([]);
  });

  it('reads one on its employer’s own site where the browser lets it into every one', async () => {
    isInEverySite = true;
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'careers', name: 'jobs.northwind.example', company: 'Northwind Freight' };
    await kept(2000, { SE: [{ ...job('1'), job: 'jobs/1' }] });
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('fillfree couldn’t get this job’s posting.')).toBeVisible();
    const there = 'https://jobs.northwind.example/jobs/1';
    await expect
      .element(page.getByRole('link', { name: 'Read it there' }))
      .toHaveAttribute('href', there);
    expect(asked).toEqual([there]);

    const words = '<p>We sail every night, and mend the boats by day.</p>'.repeat(5);
    postings.set(there, `<nav>Boats</nav><h1>Software Engineer 1</h1>${words}`);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.element(page.getByText(/We sail every night/).first()).toBeVisible();
    await expect.element(page.getByText('Boats', { exact: true })).not.toBeInTheDocument();
    await expect.element(page.getByRole('link', { name: 'Read it there' })).not.toBeInTheDocument();
  });

  it('says a posting on its employer’s own site asked for too little to work out a fit', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'careers', name: 'jobs.northwind.example', company: 'Northwind Freight' };
    const { asks: _, ...alone } = job('1');
    await kept(2000, { SE: [alone] });
    show();
    await open('Software Engineer 1');
    await expect
      .element(page.getByText('Its posting says too little to work out a fit.'))
      .toBeVisible();
    await expect.element(page.getByRole('link', { name: 'Read it there' })).toBeVisible();
  });

  it('lists Startup Jobs’ jobs among the others, less the ones on their employer’s own board', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { ...NORTHWIND, company: 'Kelpline Ports' };
    await kept(2000, { SE: [job('1'), job('4')] });
    const inGermany = job('3', { countries: ['DE'] });
    await keptThere(
      2000,
      [job('1'), job('2'), inGermany].map((one) => ({
        ...one,
        job: `sj-${one.job}?utm_source=mine`,
      })),
    );
    history.replaceState(null, '', '#/jobs?order=newest');
    show();
    await expect.element(page.getByText('3 jobs')).toBeVisible();
    await expect
      .poll(titles)
      .toEqual(['Software Engineer 1', 'Software Engineer 2', 'Software Engineer 4']);
    await expect.element(row(0)).toMatchTextContent(/via Lever/);
    // By the address it gave, the link saying the job's title, as its terms ask.
    await expect
      .element(row(1).getByRole('link', { name: 'Startup Jobs: Software Engineer 2' }))
      .toHaveAttribute('href', 'https://startup.jobs/sj-2?utm_source=mine');
    await expect.element(row(1).getByText(fitFrom('Software Engineer 2'))).toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: 'Find where to apply: Software Engineer 2' }))
      .toBeVisible();
    await page.getByRole('button', { name: /^Found on/ }).click();
    await expect.element(page.getByRole('option', { name: /^Startup Jobs/ })).toBeVisible();
  });

  it('opens one on Startup Jobs with its posting, asked for with their key', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [] });
    await keptThere(
      2000,
      [job('1')].map((one) => ({ ...one, job: 'sj-71' })),
    );
    startupJobsKey = 'sj_harbour';
    const signed =
      '<p>Originally posted on <a href="https://startup.jobs/sj-71">startup.jobs</a></p>';
    postings.set('https://api.startup.jobs/v1/jobs/71', {
      data: inApi({ id: 71, description_html: `<p>We sail every night.</p>${signed}` }),
    });
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(asked).toEqual(['https://api.startup.jobs/v1/jobs/71']);
    expect(keys).toEqual(['Bearer sj_harbour']);
    // Its terms have it read again or let go within days of that.
    expect((await db.postings.toArray())[0]?.readAt).toBeGreaterThan(NOW);
    await expect.element(page.getByText('Originally posted on startup.jobs')).toBeVisible();
    await expect.element(page.getByText('Add a Startup Jobs key')).not.toBeInTheDocument();
    await expect
      .element(page.getByRole('link', { name: 'startup.jobs', exact: true }))
      .toHaveAttribute('href', 'https://startup.jobs/');
    await expect
      .element(page.getByRole('button', { name: 'Find where to apply: Software Engineer 1' }))
      .toBeVisible();
  });

  it('asks Startup Jobs for the posting of one they’ve kept from elsewhere with none', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [] });
    await keptThere(2000, [{ ...job('1'), job: 'sj-71' }]);
    const { id: jobId } = await new JobsRepository(db).keep({
      source: 'remote-ok',
      sourceId: '9',
      title: 'Software Engineer 1',
      company: 'Kelpline Ports',
      listing: 'https://remoteok.com/remote-jobs/9',
    });
    startupJobsKey = 'sj_harbour';
    postings.set('https://api.startup.jobs/v1/jobs/71', {
      data: inApi({ id: 71, description_html: '<p>We sail every night.</p>' }),
    });
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(asked).toEqual(['https://api.startup.jobs/v1/jobs/71']);
    expect(await db.postings.get(jobId)).toMatchObject({ from: 'startup-jobs|71' });
  });

  it('asks the one it was kept from, of Startup Jobs and Himalayas, and the other without a key', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [] });
    await keptThere(2000, [{ ...job('1'), job: 'sj-71' }]);
    const { id: jobId } = await keepFirst();
    employer = { board: 'himalayas', name: 'kelpline', company: 'Kelpline Ports' };
    await kept(3000, { SE: [job('1')] });
    const onHimalayas = 'https://himalayas.app/jobs/api/companies/kelpline/jobs/1';
    postings.set(onHimalayas, { job: { description: '<p>We sail every night.</p>' } });
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(asked).toEqual([onHimalayas]);
    root?.unmount();
    document.body.innerHTML = '';

    await db.postings.delete(jobId);
    asked = [];
    startupJobsKey = 'sj_harbour';
    const there = 'https://api.startup.jobs/v1/jobs/71';
    postings.set(there, {
      data: inApi({ id: 71, description_html: '<p>We sail every day.</p>' }),
    });
    show();
    await expect.element(page.getByText('We sail every day.')).toBeVisible();
    expect(asked).toEqual([there]);
  });

  it('still lists one from Startup Jobs they’ve opened, once its employer’s own board has it', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [] });
    await keptThere(2000, [{ ...job('1'), job: 'sj-71' }]);
    const mine = await keepFirst();
    employer = { ...NORTHWIND, company: 'Kelpline Ports' };
    const readWith = async (places: string[]) => {
      await kept(3000, { SE: [job('1', { places })] });
      await keptThere(2000, []);
      // As it was before they opened it, when only its employer's was listed.
      expect(await listedWith([])).toHaveLength(1);
      return listedWith([mine]);
    };
    // One in another town of the same country is another job, and theirs stays beside it.
    const apart = await readWith(['Haarlem']);
    expect(new Set(apart.map(({ id }) => id))).toEqual(
      new Set([mine.id, 'board|lever|northwind/1']),
    );

    expect(await readWith(['Ystad'])).toMatchObject([
      { id: mine.id, source: 'lever', said: { countries: ['SE'] } },
    ]);
    postings.set(`${POSTING}1`, POSTED);
    // Its employer's own board comes before Startup Jobs, key or not.
    startupJobsKey = 'sj_harbour';
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(asked).toEqual([`${POSTING}1`]);
  });

  it('asks Startup Jobs for no posting without a key it takes, and has the way to add one', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [] });
    const { asks: _, ...alone } = job('1');
    await keptThere(2000, [{ ...alone, job: 'sj-71' }]);
    show();
    await open('Software Engineer 1');
    const words =
      'Without a key, Startup Jobs gives only the title. A key is free, and brings its posting and how well it fits you.';
    await expect.element(page.getByText(words)).toBeVisible();
    const add = page.getByRole('link', { name: 'Add a Startup Jobs key' });
    await expect.element(add).toHaveAttribute('href', '#/settings/jobs?focus=startup-jobs');
    root?.unmount();
    document.body.innerHTML = '';

    startupJobsKey = 'sj_old';
    await keptThere(2000, [], { refused: true });
    show();
    await expect.element(page.getByText(words)).toBeVisible();
    expect(asked).toEqual([]);
  });

  it('has the fit of one a key brought before, and says its posting takes one', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [] });
    await keptThere(2000, [{ ...job('1'), job: 'sj-71' }]);
    show();
    await open('Software Engineer 1');
    const words = 'Startup Jobs gives its posting only with a key, which is free.';
    await expect.element(page.getByText(words)).toBeVisible();
    await expect
      .element(page.getByText(fitFrom('Software Engineer 1')).first())
      .toBeInTheDocument();
    await expect.element(page.getByRole('link', { name: 'Add a Startup Jobs key' })).toBeVisible();
    await expect.element(page.getByText(/^Without a key/)).not.toBeInTheDocument();
  });

  it('shows the posting another source gave of one on the New Grad list, with its fit', async () => {
    await settings.set('boardPlaces', ['US']);
    employer = { board: 'new-grad', name: 'northwind', company: 'Northwind Freight' };
    const { asks: _, ...alone } = job('1', { title: 'Software Engineer', countries: ['US'] });
    await kept(2000, { US: [{ ...alone, job: '4k2' }] });
    const { id: jobId } = await keepFirst();
    await db.postings.put({ jobId, from: 'remote-ok|9', stamp: '0'.repeat(64), parts: PARTS });
    show();
    await open('Software Engineer');

    await expect.element(page.getByText('Tidal modelling').first()).toBeVisible();
    await expect.element(page.getByText(/gives only the title/)).not.toBeInTheDocument();
    await expect
      .element(page.getByText(/its posting says little of what it asks for\.$/))
      .toBeVisible();
  });

  it('says its fit while its posting is asked for, and asks again where it can’t be had', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1')] });
    let answer: (() => void) | undefined;
    held = new Promise((resolve) => {
      answer = resolve;
    });
    show();
    await open('Software Engineer 1');

    await expect.element(page.getByText('Getting its posting')).toBeInTheDocument();
    await expect
      .element(page.getByText(fitFrom('Software Engineer 1')).first())
      .toBeInTheDocument();
    answer?.();
    await expect.element(page.getByText('fillfree couldn’t get this job’s posting.')).toBeVisible();
    await expectReportIt('E610', 'jobs');

    postings.set(`${POSTING}1`, POSTED);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('shows one opened before as it was, then as its board has it now', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1')] });
    postings.set(`${POSTING}1`, POSTED);
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    root?.unmount();

    postings.set(`${POSTING}1`, { ...POSTED, description: '<div>We sail every day.</div>' });
    let answer: (() => void) | undefined;
    held = new Promise((resolve) => {
      answer = resolve;
    });
    show();
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    answer?.();
    await expect.element(page.getByText('We sail every day.')).toBeVisible();
    root?.unmount();

    // And where the board can't be read, what's kept stays.
    postings.clear();
    asked = [];
    show();
    await expect.element(page.getByText('We sail every day.')).toBeVisible();
    await expect.poll(() => asked).toHaveLength(1);
    await expect.element(page.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    root?.unmount();
    let tried = 0;
    show({
      open: () => {
        tried += 1;
        return Promise.reject(new Error('No room to keep it.'));
      },
    });
    await expect.element(page.getByText('We sail every day.')).toBeVisible();
    await expect.poll(() => tried).toBe(1);
    await expect.element(page.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('opens the one the feed kept since, where it’s the same job from another board', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1', { visa: 'yes' })] });
    postings.set(`${POSTING}1`, POSTED);
    show();
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    const mine = await keepSame();
    location.hash = '#/jobs/board%7Clever%7Cnorthwind%2F1';

    await expect.poll(() => location.hash).toBe(`#/jobs/${mine.id}`);
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(await db.jobs.count()).toBe(1);
    location.hash = '#/jobs';
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    // As the board has it still.
    await expect.element(page.getByText('Sponsors a visa')).toBeInTheDocument();
  });

  it('opens the one the feed kept from the address it has on the board', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1'), job('2')] });
    const mine = await keepSame();
    postings.set(`${POSTING}1`, POSTED);
    history.replaceState(null, '', '#/jobs/board%7Clever%7Cnorthwind%2F1?order=newest');
    show();

    await expect.poll(() => location.hash).toBe(`#/jobs/${mine.id}?order=newest`);
    // Nor has it a posting here, so the board it's on too is asked for it: once.
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(asked).toEqual([`${POSTING}1`]);
    expect(await db.postings.get(mine.id)).toMatchObject({ from: 'lever|northwind/1' });
  });

  it('asks Himalayas for the posting of one they’ve kept that has none, and once it has, no more', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'himalayas', name: 'northwind', company: 'Northwind Freight' };
    await kept(2000, { SE: [job('1')] });
    const { id: jobId } = await keepSame();
    const its = 'https://himalayas.app/jobs/api/companies/northwind/jobs/1';
    postings.set(its, { job: { description: '<p>We sail every night.</p>' } });
    show();
    await open('Software Engineer 1');

    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(asked).toEqual([its]);
    expect(await db.postings.get(jobId)).toMatchObject({ from: 'himalayas|northwind/1' });
    root?.unmount();
    show();
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(asked).toEqual([its]);
  });

  it('asks its employer’s board for one opened from Himalayas that they’ve kept from there', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'himalayas', name: 'northwind', company: 'Northwind Freight' };
    await kept(2000, { SE: [job('1')] });
    postings.set(`${POSTING}7`, POSTED);
    show();
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    await new JobsRepository(db).keep({
      source: 'lever',
      sourceId: 'northwind/7',
      title: 'Software Engineer 1',
      company: 'Northwind Freight',
      listing: 'https://jobs.lever.co/northwind/7',
    });
    await open('Software Engineer 1');

    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(new Set(asked)).toEqual(new Set([`${POSTING}7`]));
  });

  it('asks Himalayas where the employer’s own board gives nothing, and says so where no one does', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'himalayas', name: 'northwind', company: 'Northwind Freight' };
    await kept(2000, { SE: [job('1'), job('2')] });
    const jobs = new JobsRepository(db);
    const from = (number: string, listing: string) =>
      jobs.keep({
        source: 'page',
        sourceId: number,
        title: `Software Engineer ${number}`,
        company: 'Northwind Freight',
        listing,
      });
    // One board gives no one its postings, and the other hasn't this one.
    await from('1', 'https://northwind.wd3.myworkdayjobs.com/en-US/careers/job/Ystad/Engineer_R-1');
    await from('2', 'https://jobs.lever.co/northwind/2');
    const its = (number: string) =>
      `https://himalayas.app/jobs/api/companies/northwind/jobs/${number}`;
    postings.set(its('1'), { job: { description: '<p>We sail every night.</p>' } });
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    expect(asked).toEqual([its('1')]);

    location.hash = '#/jobs';
    asked = [];
    await open('Software Engineer 2');
    await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    expect(asked).toEqual([`${POSTING}2`, its('2')]);
  });

  it('has Himalayas’ posting as it is now, while the employer’s own board gives nothing', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'himalayas', name: 'northwind', company: 'Northwind Freight' };
    await kept(2000, { SE: [job('1')] });
    const listed = await keepFirst();
    const mine = await new JobsRepository(db).keep({
      ...{ source: 'lever', sourceId: 'northwind/1', title: listed.title },
      ...{ company: listed.company, place: listed.place },
      listing: 'https://jobs.lever.co/northwind/1',
    });
    expect(mine).toMatchObject({ id: listed.id, source: 'lever' });
    const its = 'https://himalayas.app/jobs/api/companies/northwind/jobs/1';
    const said = (words: string) => postings.set(its, { job: { description: `<p>${words}</p>` } });
    said('We sail every night.');
    show();
    await open('Software Engineer 1');
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    root?.unmount();

    said('We sail every day.');
    show();
    await expect.element(page.getByText('We sail every day.')).toBeVisible();
    root?.unmount();

    // Once its employer's gives one, that's the one shown, and Himalayas isn't asked.
    postings.set(`${POSTING}1`, { ...POSTED, description: '<div>We sail at dawn.</div>' });
    asked = [];
    show();
    await expect.element(page.getByText('We sail at dawn.')).toBeVisible();
    expect(asked).toEqual([`${POSTING}1`]);
  });

  it('has no posting to ask for of one on the New Grad list that they kept from Workday', async () => {
    await settings.set('boardPlaces', ['SE']);
    employer = { board: 'new-grad', name: 'northwind', company: 'Northwind Freight' };
    const { asks: _, ...alone } = job('1');
    await kept(2000, { SE: [{ ...alone, job: '4k2' }] });
    await new JobsRepository(db).keep({
      source: 'page',
      sourceId: '1',
      title: 'Software Engineer 1',
      company: 'Northwind Freight',
      listing: 'https://northwind.wd3.myworkdayjobs.com/en-US/careers/job/Ystad/Engineer_R-1',
    });
    show();
    await open('Software Engineer 1');
    await expect
      .element(page.getByText('Its board gave only the title, so there’s no fit to work out.'))
      .toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it('has the fit of one they’ve kept once its country comes, with the page open', async () => {
    await settings.set('boardPlaces', ['DE']);
    await kept(2000, { DE: [job('2')], SE: [job('1')] });
    await keepSame();
    show();
    await expect.element(page.getByText('2 jobs', { exact: true })).toBeVisible();
    await expect.element(list().getByText(fitFrom('Software Engineer 2'))).toBeInTheDocument();
    const fits = () =>
      list()
        .getByText(/^Fit \d+ of 100$/)
        .elements();
    expect(fits()).toHaveLength(1);

    await page.getByRole('button', { name: 'Germany', exact: true }).click();
    await page.getByRole('option', { name: /^Sweden/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.poll(() => fits().length).toBe(2);
    expect(titles()).toHaveLength(2);
  });

  it('opens the one the feed kept that’s listed, where the board has two it could be', async () => {
    await settings.set('boardPlaces', ['SE']);
    const twin = job('2', { title: 'Software Engineer 1' });
    await kept(2000, { SE: [job('1', { visa: 'yes' }), twin] });
    postings.set(`${POSTING}1`, POSTED);
    const mine = await keepSame();
    history.replaceState(null, '', '#/jobs?order=newest');
    show();
    await expect.element(page.getByText('3 jobs', { exact: true })).toBeVisible();
    await expect.element(row(0)).toMatchTextContent(/via Remote OK/);
    location.hash = '#/jobs/board%7Clever%7Cnorthwind%2F1?order=newest';

    await expect.poll(() => location.hash).toBe(`#/jobs/${mine.id}?order=newest`);
    await expect.element(page.getByText('We sail every night.')).toBeVisible();
    const apply = page.getByRole('link', { name: 'Apply: Software Engineer 1' });
    await expect.element(apply).toBeVisible();
    location.hash = '#/jobs?order=newest';
    await expect.element(page.getByText('2 jobs', { exact: true })).toBeVisible();
    // Its row has what the one opened had: its employer's page, its fit and what the board says.
    await expect.element(row(0)).toMatchTextContent(/via Lever.*Sponsors a visa/);
    await expect.element(row(0).getByText(fitFrom('Software Engineer 1'))).toBeInTheDocument();
  });

  it('stays with another opened while that one’s board was asked', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1'), job('2')] });
    postings.set(`${POSTING}1`, POSTED);
    let answer: (() => void) | undefined;
    held = new Promise((resolve) => {
      answer = resolve;
    });
    show();
    await expect.element(page.getByText('2 jobs', { exact: true })).toBeVisible();
    await keepSame();
    location.hash = '#/jobs/board%7Clever%7Cnorthwind%2F1';
    await expect.poll(() => asked).toEqual([`${POSTING}1`]);

    const second = '#/jobs/board%7Clever%7Cnorthwind%2F2';
    location.hash = second;
    await expect.element(page.getByRole('heading', { name: 'Software Engineer 2' })).toBeVisible();
    answer?.();
    // Once the first is read, the list has it once, as the feed's.
    await expect.poll(() => db.postings.count()).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(location.hash).toBe(second);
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
    came = () => new Promise(() => undefined);
    await settings.set('boardPlaces', ['NO']);
    await expect.poll(rowsHeld).toBe(3);
    await expect.element(page.getByText(/match this search|right now/)).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(reads).toBe(1);
    await kept(2000, places, ['NO']);
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    await expect.poll(titles).toEqual(['Software Engineer 3']);
  });

  it('says why the jobs in a country they’ve just chosen aren’t here, and nothing of there being none', async () => {
    const places = { SE: [job('1')], NO: [job('3')] };
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, places, ['SE']);
    came = () => Promise.resolve(false);
    show();
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    await settings.set('boardPlaces', ['NO']);
    await expect.element(page.getByText(/^The job board couldn’t be reached/)).toBeVisible();
    await expect.element(page.getByText('0 jobs', { exact: true })).toBeVisible();
    await expect.element(page.getByText(/right now|match this/)).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Change countries' })).toBeVisible();
  });

  it('says it’s the computer that has no room for them, where it’s that, and offers fewer countries', async () => {
    const background = new BroadcastChannel('fillfree-room');
    const places = { SE: [job('1')], NO: [job('3')] };
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, places, ['SE']);
    came = () => Promise.resolve(false);
    show();
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    try {
      // As the background says, whose write of the country's file it is.
      background.postMessage(['shelves']);
      await settings.set('boardPlaces', ['SE', 'NO']);
      await expect
        .element(page.getByText(/^This computer has no room for these jobs/))
        .toBeVisible();
      await expectReportIt('E719', 'jobs');
      await expect.element(page.getByText(/^The job board couldn/)).not.toBeInTheDocument();
      await expect.element(page.getByRole('button', { name: 'Change countries' })).toBeVisible();
    } finally {
      background.postMessage([]);
      background.close();
      await new Promise((done) => setTimeout(done, 20));
    }
  });

  it('has what a refresh brings as “Jobs” is pressed, and says which are new', async () => {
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
    await new Promise((settle) => setTimeout(settle, 200));
    expect(titles()).toEqual(['Software Engineer 2']);

    sayPressed('jobs');
    await expect.element(page.getByText('2 jobs')).toBeVisible();
    await expect.element(row(0).getByText('New', { exact: true })).toBeVisible();
    expect(row(1).getByText('New', { exact: true }).elements()).toEqual([]);
    expect(await settings.get('boardSeenAt')).toBe(3000);

    // The next that comes joins it: both came since their last visit.
    await kept(4000, { SE: [job('0', { foundAt: 3500 }), fresh, job('2')] });
    sayPressed('jobs');
    await expect.element(page.getByText('3 jobs')).toBeVisible();
    await expect.element(list().getByText('New', { exact: true })).toHaveLength(2);
  });

  it('has a refresh’s jobs come in by themselves where there were none, reading once for each', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [] });
    show();
    await expect.poll(() => reads).toBeGreaterThan(0);
    // It’s up to date with none, so there’s nothing to read it again for.
    await new Promise((settle) => setTimeout(settle, 300));
    const before = reads;
    expect(before).toBeLessThanOrEqual(2);

    await kept(3000, { SE: [job('1')] });
    await expect.poll(titles).toEqual(['Software Engineer 1']);
    await new Promise((settle) => setTimeout(settle, 300));
    expect(reads - before).toBeLessThanOrEqual(2);
  });

  it('leaves a search’s jobs from another country as they are through a refresh, with none in theirs', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [], NO: [job('2')] });
    history.replaceState(null, '', '#/jobs?where=Norway');
    show();
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    await new Promise((settle) => setTimeout(settle, 300));
    const before = reads;

    await kept(3000, { SE: [], NO: [job('1'), job('2')] });
    await new Promise((settle) => setTimeout(settle, 300));
    expect(titles()).toEqual(['Software Engineer 2']);
    expect(reads).toBe(before);
  });

  it('has what’s new on Startup Jobs then too, by a time of its own', async () => {
    const there = (id: string, over: Partial<BoardJob> = {}) => {
      const { foundAt: _, ...one } = job(id);
      return { ...one, ...over, job: `sj-${id}` };
    };
    await settings.set('boardPlaces', ['SE']);
    await settings.set('boardSeenAt', 5000);
    await settings.set('startupJobsSeenAt', 800);
    await kept(5000, { SE: [job('5')] });
    await keptThere(1000, [there('3')]);
    history.replaceState(null, '', '#/jobs?order=newest');
    show();
    await expect.element(page.getByText('2 jobs')).toBeVisible();
    await expect.poll(() => settings.get('startupJobsSeenAt')).toBe(1000);
    // Found after they last looked at Startup Jobs, though before the files they've seen.
    await keptThere(2000, [there('1', { foundAt: 1500 })]);
    sayPressed('jobs');
    await expect.element(page.getByText('3 jobs')).toBeVisible();
    await expect.element(row(0).getByText('New', { exact: true })).toBeVisible();
    expect(list().getByText('New', { exact: true }).elements()).toHaveLength(1);
    expect(reads).toBe(2);
    expect(await settings.get('startupJobsSeenAt')).toBe(2000);
    expect(await settings.get('boardSeenAt')).toBe(5000);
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

  it('lists the feed’s where a country’s file can’t be read', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1')] });
    await db.shelves.put({ name: tableFile('SE-2000'), bytes: new Uint8Array([1, 2, 3]) });
    await fromFeed(NOW);
    show();
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
    await expect.poll(titles).toEqual(['Fleet Planner']);

    // What a refresh brings isn't, until the jobs are read again.
    await kept(3000, { SE: [job('1')], EU: [job('2')] });
    await db.shelves.put({ name: tableFile('SE-3000'), bytes: new Uint8Array([1, 2, 3]) });
    await new Promise((settle) => setTimeout(settle, 200));
    expect(titles()).toEqual(['Fleet Planner']);
  });

  /**
   * Two jobs in Sweden, the newest asking for neither of what they have, with no words here yet:
   * chosen with any others, whose jobs haven't come.
   */
  const withoutWords = async (...others: string[]) => {
    await settings.set('boardPlaces', ['SE', ...others]);
    const other = asksOf({ title: 'Night Cook', company: NORTHWIND.company, place: '' }, [
      { headings: ['Requirements'], lines: ['Galley ovens', 'Winch repairs'] },
    ]);
    const places = {
      SE: [job('1', { asks: other }), job('2')],
      ...Object.fromEntries(others.map((place) => [place, [job('4')]])),
    };
    await kept(2000, places, ['SE']);
    const names = await db.shelves.toCollection().primaryKeys();
    await db.shelves.bulkDelete(names.filter((name) => name.startsWith('words/')));
    return places;
  };

  it('reads the board once where it can’t be read, until something more comes to it', async () => {
    await settings.set('boardPlaces', ['SE', 'DE']);
    let arrive: ((came: boolean) => void) | undefined;
    came = () =>
      new Promise((resolve) => {
        arrive = resolve;
      });
    await kept(2000, { SE: [job('1')], DE: [job('2')] }, ['SE']);
    await fromFeed(NOW);
    let isBroken = true;
    const read = beside();
    show({
      read: (...asked) =>
        isBroken ? Promise.reject(new Error('The database is closed.')) : read(...asked),
    });
    await expect.poll(titles).toEqual(['Fleet Planner']);
    // Once more for what's there, and no more than that however long it's left.
    await expect.poll(() => reads).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(reads).toBe(2);
    expect(titles()).toEqual(['Fleet Planner']);

    isBroken = false;
    await kept(2000, { SE: [job('1')], DE: [job('2')] });
    arrive?.(true);
    await expect.poll(titles).toHaveLength(3);
  });

  it('gets the words of a profile that’s changed since, and lists by fit once they’re here', async () => {
    const places = await withoutWords();
    let come: (() => void) | undefined;
    came = async () => {
      await new Promise<void>((resolve) => {
        come = resolve;
      });
      await kept(2000, places);
      return true;
    };
    show();
    await expect.element(page.getByText('2 jobs', { exact: true })).toBeVisible();
    await expect.poll(() => asks).toBe(1);
    await new Promise((settle) => setTimeout(settle, 200));
    expect(titles()).toEqual([]);

    come?.();
    await expect.poll(titles).toEqual(['Software Engineer 2', 'Software Engineer 1']);
    await expect.element(row(0).getByText(fitFrom('Software Engineer 2'))).toBeInTheDocument();
    expect(asks).toBe(1);
  });

  it('gets the words for the jobs in other countries too, after theirs', async () => {
    await settings.set('boardPlaces', ['SE']);
    const inKiel = { places: ['Kiel'], countries: ['DE'] };
    await kept(2000, { SE: [job('1')], DE: [job('2', inKiel)] });
    const all = await db.shelves.toArray();
    const isWords = ({ name }: { name: string }) => name.startsWith('words/');
    await db.shelves.bulkDelete(all.filter(isWords).map(({ name }) => name));
    /** Puts some of them back and says so, as the background does. */
    const back = (isOne: (name: string) => boolean) =>
      db.shelves.bulkPut(all.filter((row) => !isWords(row) || isOne(row.name)));
    let come: (() => void) | undefined;
    came = async () => {
      await back((name) => name.startsWith('words/SE'));
      await new Promise<void>((resolve) => {
        come = resolve;
      });
      await back(() => true);
      return true;
    };
    show();
    await expect.poll(titles).toEqual(['Software Engineer 1']);
    await expect.element(row(0).getByText(fitFrom('Software Engineer 1'))).toBeInTheDocument();
    await page.getByRole('textbox', { name: 'Where' }).fill('Kiel');
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    expect(row(0).getByText(fitFrom('Software Engineer 2')).elements()).toEqual([]);

    come?.();
    await expect.element(row(0).getByText(fitFrom('Software Engineer 2'))).toBeInTheDocument();
    expect(asks).toBe(1);
  });

  it('lists by fit as soon as the words for their jobs are here, with other shelves to come', async () => {
    const places = await withoutWords();
    let isDone = false;
    came = async () => {
      await kept(2000, places);
      return new Promise((resolve) => {
        onTestFinished(() => {
          isDone = true;
          resolve(true);
        });
      });
    };
    show();
    await expect.poll(titles).toEqual(['Software Engineer 2', 'Software Engineer 1']);
    expect(isDone).toBe(false);
  });

  /** Keeps these with no words for the jobs in Germany until told, and gives the way to tell. */
  const wordsHeld = async (places: Record<string, BoardJob[]>) => {
    await settings.set('boardPlaces', Object.keys(places));
    await kept(2000, places);
    const all = await db.shelves.toArray();
    const isHeld = ({ name }: { name: string }) => name.startsWith('words/DE');
    await db.shelves.bulkDelete(all.filter(isHeld).map(({ name }) => name));
    let come: (() => void) | undefined;
    came = async () => {
      await new Promise<void>((resolve) => {
        come = resolve;
      });
      await db.shelves.bulkPut(all);
      return true;
    };
    return async () => {
      await expect.poll(() => come).toBeDefined();
      come?.();
    };
  };
  /** One that asks for what they have none of. */
  const unlike = (id: string) =>
    job(id, {
      asks: asksOf({ title: 'Night Cook', company: NORTHWIND.company, place: '' }, [
        { headings: ['Requirements'], lines: ['Galley ovens', 'Winch repairs'] },
      ]),
    });

  it('lists the best of those whose words are here while the others’ come, best fit first', async () => {
    const places = { SE: [unlike('1'), job('2')], DE: [job('4')] };
    const come = await wordsHeld(places);
    show();
    const [first, low, other] = [2, 1, 4].map((id) => `Software Engineer ${String(id)}`);
    await expect.poll(titles).toEqual([first, low, other]);
    // How many fit isn't said until it's known of them all.
    await expect.element(page.getByText('In Sweden and Germany.', { exact: true })).toBeVisible();
    await expect.element(page.getByText('3 jobs', { exact: true })).toBeVisible();
    await expect.element(page.getByText(/you well/)).not.toBeInTheDocument();
    expect(row(2).getByText(/^Fit /).elements()).toEqual([]);
    await expect.element(page.getByRole('button', { name: /^Best fit first/ })).toBeVisible();
    // The words are here before it's said that all of them are, and the list changes once.
    await kept(2000, places);
    await new Promise((settle) => setTimeout(settle, 300));
    expect(titles()).toEqual([first, low, other]);

    await come();
    await expect.poll(titles).toEqual([first, other, low]);
    await expect.element(page.getByText('2 fit you well.')).toBeVisible();
    await expect.element(page.getByText(/^Of 3 jobs in .*, each scored out of 100/)).toBeVisible();
    await expect.element(row(1).getByText(fitFrom('Software Engineer 4'))).toBeInTheDocument();
  });

  /** Keeps the newest jobs in Sweden with the others still to come, and gives the ways to bring those. */
  const newestKept = async (newest: BoardJob[], others: BoardJob[]) => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [...newest, ...others] });
    const parts: Part[] = [];
    for (const [name, jobs] of Object.entries({ others, newest })) {
      await keepBoard(db, { SE: [{ employer, jobs }] }, { at: 2000, name });
      parts.push(...((await shelvesHere(db))?.shelves['SE']?.parts ?? []));
    }
    const jobs = newest.length + others.length;
    const row = { name: SHELF_INDEX, isOfOne: true, form: FORM } as const;
    const part = { jobs, parts: parts.slice(1), without: 1 };
    await db.shelves.put({ ...row, at: 0, shelves: { SE: part }, coming: ['SE', SEVERAL] });
    let come: (() => void) | undefined;
    came = async () => {
      await new Promise<void>((resolve) => {
        come = resolve;
      });
      return true;
    };
    const putIn = (coming: string[]) =>
      db.shelves.put({ ...row, at: 0, shelves: { SE: { jobs, parts } }, coming });
    return {
      /** As it's said once its table is here, with other shelves still to come. */
      theirs: () => putIn([SEVERAL]),
      all: async () => {
        await putIn([]);
        await expect.poll(() => come).toBeDefined();
        come?.();
      },
    };
  };

  it('lists the newest of a country’s jobs while the rest are to come, then the best of them all', async () => {
    const come = await newestKept([unlike('1'), job('2')], [unlike('3'), job('4')]);
    show();
    const titled = (id: number) => `Software Engineer ${String(id)}`;
    await expect.poll(titles).toEqual([2, 1].map(titled));
    const partial = page.getByText(/^\d jobs?$|you well|scored/);
    await expect.element(page.getByText('In Sweden.', { exact: true })).toBeVisible();
    await expect.element(partial).not.toBeInTheDocument();

    await come.theirs();
    await expect.poll(() => titles().toSorted()).toEqual([1, 2, 3, 4].map(titled));
    expect(new Set(titles().slice(0, 2))).toEqual(new Set([2, 4].map(titled)));
    await expect.element(partial).not.toBeInTheDocument();

    await come.all();
    await expect.element(page.getByText('4 jobs', { exact: true })).toBeVisible();
    await expect.element(page.getByText('2 fit you well.')).toBeVisible();
    await expect.element(page.getByText(/^Of 4 jobs .*, each scored out of 100/)).toBeVisible();
  });

  it('waits to put them in order while none of the newest fits well, and one of the rest could', async () => {
    const come = await newestKept([unlike('1')], [job('4'), unlike('3')]);
    show();
    await expect.poll(rowsHeld).toBe(3);
    await new Promise((settle) => setTimeout(settle, 200));
    expect(titles()).toEqual([]);
    await come.theirs();
    await expect.poll(() => titles()[0]).toBe('Software Engineer 4');
    await expect.element(page.getByRole('button', { name: /^Best fit first/ })).toBeVisible();
  });

  it('waits to put them in order while none scored so far fits well, and another could', async () => {
    const come = await wordsHeld({ SE: [unlike('1')], DE: [unlike('2'), job('4')] });
    show();
    await expect.element(page.getByText('3 jobs', { exact: true })).toBeVisible();
    await expect.poll(rowsHeld).toBe(3);
    await new Promise((settle) => setTimeout(settle, 200));
    expect(titles()).toEqual([]);

    await come();
    await expect.poll(titles).toEqual([4, 1, 2].map((id) => `Software Engineer ${String(id)}`));
  });

  it('opens best fit first where the feed keeps one as the last scores come', async () => {
    const come = await wordsHeld({ SE: [unlike('1')], DE: [unlike('2'), job('4')] });
    show();
    await expect.poll(rowsHeld).toBe(3);
    await fromFeed(NOW);
    await come();
    await expect.poll(() => titles()[0]).toBe('Software Engineer 4');
    await expect.element(page.getByRole('button', { name: /^Best fit first/ })).toBeVisible();
  });

  it('lists a country they change to while its scores come, and says how many fit once they’re here', async () => {
    const come = await wordsHeld({ SE: [job('2')], DE: [job('4')] });
    await settings.set('boardPlaces', ['SE']);
    show();
    await expect.element(page.getByText('1 fits you well.')).toBeVisible();
    await settings.set('boardPlaces', ['DE']);
    await expect.poll(titles).toEqual(['Software Engineer 4']);
    await expect.element(page.getByText('In Germany.', { exact: true })).toBeVisible();
    await expect.element(page.getByText(/you well|scored/)).not.toBeInTheDocument();

    await come();
    await expect.element(page.getByText('1 fits you well.')).toBeVisible();
    await expect.element(row(0).getByText(fitFrom('Software Engineer 4'))).toBeInTheDocument();
  });

  it('lists them without the fits where neither those nor another country’s jobs can be had', async () => {
    await withoutWords('DE');
    came = () => Promise.resolve(false);
    show();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 2']);
  });

  it('lists them without the fits that can’t be had, and asks for those no more', async () => {
    await withoutWords();
    came = () => Promise.resolve(false);
    show();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 2']);
    await new Promise((settle) => setTimeout(settle, 200));
    expect(list().getByText(fitFrom('Software Engineer 2')).elements()).toEqual([]);
    expect(asks).toBe(1);
  });
});

describe('a company whose own job board is empty, on the Jobs page', () => {
  const EMPTY = 'Kelpline has nothing on its job board right now.';
  const role = () => page.getByRole('textbox', { name: 'Role or company' });
  const said = () => page.getByRole('status').first().element().textContent;
  /** The page with these jobs in Sweden, and the roles it asked of the companies with none open. */
  async function showWith(...jobs: BoardJob[]) {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: jobs, DE: [job('9', { title: 'Kelpline Fitter' })] });
    const looked: string[] = [];
    show({
      emptyBoardOf: (typed) => {
        looked.push(typed);
        return Promise.resolve(/kelpline$/i.test(typed) ? 'Kelpline' : undefined);
      },
    });
    await expect.poll(titles).toHaveLength(jobs.length);
    return looked;
  }

  it('is said to be, where nothing has the words, and how they’ll know when it isn’t', async () => {
    const looked = await showWith(job('1'));
    await userEvent.fill(role(), 'cook at kelpline');
    await expect.element(page.getByText(EMPTY, { exact: true })).toBeVisible();
    const how = 'fillfree keeps looking. Save this search to see when it has something.';
    await expect.element(page.getByText(how, { exact: true })).toBeVisible();
    await expect.poll(said).toBe(`${EMPTY} ${how}`);
    expect(looked).toEqual(['cook at kelpline']);

    // Another's not said to be, nor asked about where there are jobs with its words, or none are.
    await userEvent.fill(role(), 'harbour');
    await expect.element(page.getByText('No jobs match this search.')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Clear search' }));
    await expect.poll(titles).toEqual(['Software Engineer 1']);
    expect(looked).toEqual(['cook at kelpline', 'harbour']);
  });

  it('is said to be over the few jobs with its name in them', async () => {
    await showWith(job('1'), job('2', { title: 'Kelpline Planner' }));
    await userEvent.fill(role(), 'kelpline');
    await expect.poll(titles).toEqual(['Kelpline Planner']);
    await expect.element(page.getByText(EMPTY, { exact: true })).toBeVisible();
    expect(page.getByRole('button', { name: 'Show only theirs' }).elements()).toHaveLength(0);
    await expect.poll(said).toBe(`1 of 2 jobs. ${EMPTY.slice(0, -1)}. 1 more in another country`);

    await userEvent.fill(page.getByRole('textbox', { name: 'Where' }), 'Ystad remote');
    await expect.element(page.getByText('No jobs match this search.')).not.toBeInTheDocument();
    await expect.element(page.getByText(EMPTY, { exact: true })).toBeVisible();
  });

  it('is said to be where the few jobs with its name are all in other countries', async () => {
    await showWith(job('1'));
    await userEvent.fill(role(), 'kelpline');
    await expect.element(page.getByText('No jobs in Sweden match this search.')).toBeVisible();
    await expect.element(page.getByText(EMPTY, { exact: true })).toBeVisible();
    const none = 'No jobs in Sweden match this search. 1 in another country does.';
    await expect.poll(said).toBe(`${EMPTY} ${none}`);
  });

  it('is asked of the host, and not where they turned the board off', async () => {
    const INDEX = 'https://jobs.fillfree.app/2/index.json';
    await settings.set('boardPlaces', []);
    expect(await boardHere().emptyBoardOf('kelpline')).toBeUndefined();
    expect(asked).toEqual([]);
    await settings.set('boardPlaces', ['SE']);
    // One that can't be had is none, and is logged.
    const lines: string[] = [];
    const restore = setLogSink((_level, message) => lines.push(message));
    expect(await boardHere().emptyBoardOf('kelpline')).toBeUndefined();
    restore();
    expect(asked).toEqual([INDEX]);
    expect(lines).toEqual(['Jobs: the companies with nothing open couldn’t be read']);
  });
});

describe('a company fillfree doesn’t know, on the Jobs page', () => {
  const OFFER = 'If Kelpline is a company, fillfree can look for its jobs.';
  const ASHBY = 'https://api.ashbyhq.com/posting-api/job-board/kelpline?includeCompensation=true';
  const role = () => page.getByRole('textbox', { name: 'Role or company' });
  const said = () => page.getByRole('status').first().element().textContent;
  const text = (words: string) => page.getByText(words, { exact: true });
  const press = (name: string) => page.getByRole('button', { name, exact: true });
  const employers = async () => (await settings.get('feedEmployers')).map(({ company }) => company);
  /** Long enough for what comes an answer or two later to have come. */
  const settled = () =>
    new Promise((done) => {
      setTimeout(done, 200);
    });
  /** The company's jobs, by their titles, on a board that has it. */
  const listed = (...titles: string[]) => {
    const jobs = titles.map((title, at) => ({
      ...{ id: String(at), title, location: 'Ystad, Sweden', isListed: true },
      descriptionHtml: `<p>${title}, at sea.</p>`,
    }));
    postings.set(ASHBY, { jobs });
  };
  /** The page with these jobs in Sweden, and none of a company of the name they type. */
  async function showWith(...jobs: BoardJob[]) {
    await settings.set('boardPlaces', ['SE']);
    await settings.set('feedEmployers', []);
    await kept(2000, { SE: jobs });
    show({ emptyBoardOf: () => Promise.resolve(undefined) });
    await expect.poll(titles).toHaveLength(jobs.length);
  }

  it('is looked for as they ask, its jobs listed then and there, and taken out again with “Undo”', async () => {
    listed('Purser', 'Night Cook');
    await showWith(job('1'));
    await userEvent.fill(role(), 'kelpline');
    await expect.element(text(OFFER)).toBeVisible();
    await expect.poll(said).toBe(`No jobs match this search. ${OFFER}`);
    // Nobody's asked before they press.
    expect(asked).toEqual([]);

    await press('Look for them').click();
    await expect.poll(() => titles().toSorted()).toEqual(['Night Cook', 'Purser']);
    await expect
      .element(text('Kelpline added. Its 2 open jobs are in your list.'))
      .toBeInTheDocument();
    // They carry on from the first of them.
    await expect.poll(() => document.activeElement?.textContent).toBe(titles()[0]);
    expect(await employers()).toEqual(['Kelpline']);
    expect(text(OFFER).elements()).toEqual([]);

    await press('Undo').click();
    await expect.element(text(OFFER)).toBeVisible();
    expect(await employers()).toEqual([]);
    expect(await db.jobs.count()).toBe(0);
  });

  it('is said to be looked for while it is, and can’t be asked for twice', async () => {
    listed('Purser');
    const answer = Promise.withResolvers<undefined>();
    held = answer.promise;
    await showWith(job('1'));
    await userEvent.fill(role(), 'kelpline');
    await press('Look for them').click();
    const looking = 'Looking for Kelpline on the job boards';
    await expect.element(text(looking)).toBeVisible();
    await expect.poll(said).toBe(`No jobs match this search. ${looking}`);
    const requests = asked.length;
    await press('Looking').click({ force: true });
    expect(asked).toHaveLength(requests);
    // Jobs that come meanwhile are said to be new once it’s over, as its own come with them.
    await kept(5000, { SE: [job('1'), job('2')] });
    await settled();
    expect(page.getByRole('button', { name: /new job/ }).elements()).toEqual([]);
    answer.resolve(undefined);
    await expect.poll(titles).toEqual(['Purser']);
  });

  it('leaves what’s said of another as it is, once its own answer comes', async () => {
    const [first, second] = [
      Promise.withResolvers<undefined>(),
      Promise.withResolvers<undefined>(),
    ];
    held = first.promise;
    await showWith(job('1'));
    await userEvent.fill(role(), 'kelpline');
    await press('Look for them').click();
    await expect.element(text('Looking for Kelpline on the job boards')).toBeVisible();
    held = second.promise;
    await userEvent.fill(role(), 'tidewater');
    await press('Look for them').click();
    const other = 'Looking for Tidewater on the job boards';
    await expect.element(text(other)).toBeVisible();
    held = undefined;
    first.resolve(undefined);
    await settled();
    await expect.element(text(other)).toBeVisible();
    second.resolve(undefined);
    await expect
      .element(text('fillfree couldn’t find Tidewater on the job boards it reads.'))
      .toBeVisible();
  });

  it('leaves them where they’ve gone on to, however late its jobs come', async () => {
    listed('Purser');
    await showWith(job('1'));
    for (const goOn of [
      () => userEvent.fill(role(), 'engineer'),
      () => userEvent.click(role()),
      // Back to every job, as the browser's own way back would be, with focus on nothing.
      () => {
        location.hash = '#/jobs';
        return Promise.resolve();
      },
    ]) {
      const answer = Promise.withResolvers<undefined>();
      held = answer.promise;
      await userEvent.fill(role(), 'kelpline');
      await expect.element(text(OFFER)).toBeVisible();
      await press('Look for them').click();
      await expect.element(text('Looking for Kelpline on the job boards')).toBeVisible();
      await goOn();
      await settled();
      const on = document.activeElement;
      answer.resolve(undefined);
      await expect.element(text('Kelpline added. Its one open job is in your list.')).toBeVisible();
      await settled();
      expect(titles().length).toBeGreaterThan(0);
      expect(document.activeElement).toBe(on);
      await press('Undo').click();
      await expect.poll(() => db.jobs.count()).toBe(0);
      await settled();
    }
  });

  it('leaves the next search alone where none of its jobs are what they were after', async () => {
    listed('Purser');
    await showWith(job('1'));
    await userEvent.fill(role(), 'diver at Kelpline');
    await press('Look for them').click();
    await expect.poll(employers).toEqual(['Kelpline']);
    await settled();
    expect(titles()).toEqual([]);
    await userEvent.fill(role(), 'purser');
    await expect.poll(titles).toEqual(['Purser']);
    await settled();
    expect(document.activeElement).toBe(role().element());
  });

  it('says what comes of another, where the one before is taken out again meanwhile', async () => {
    listed('Purser');
    const [first, second] = [
      Promise.withResolvers<undefined>(),
      Promise.withResolvers<undefined>(),
    ];
    held = first.promise;
    await showWith(job('1'));
    await userEvent.fill(role(), 'kelpline');
    await press('Look for them').click();
    await expect.element(text('Looking for Kelpline on the job boards')).toBeVisible();
    held = second.promise;
    await userEvent.fill(role(), 'tidewater');
    await press('Look for them').click();
    const other = text('Looking for Tidewater on the job boards');
    await expect.element(other).toBeVisible();
    held = undefined;
    first.resolve(undefined);
    await press('Undo').click();
    await expect.poll(employers).toEqual([]);
    await settled();
    await expect.element(other).toBeVisible();
    second.resolve(undefined);
    await expect
      .element(text('fillfree couldn’t find Tidewater on the job boards it reads.'))
      .toBeVisible();
  });

  it('says so where it can’t be taken out again, and can be asked to once more', async () => {
    listed('Purser');
    await showWith(job('1'));
    await userEvent.fill(role(), 'kelpline');
    await press('Look for them').click();
    await expect.poll(titles).toEqual(['Purser']);
    const restore = setLogSink(() => undefined);
    const set = vi.spyOn(SettingsRepository.prototype, 'update').mockRejectedValueOnce(new Error());
    await press('Undo').click();
    await expect.element(page.getByText(/E\d{3}/)).toBeVisible();
    set.mockRestore();
    restore();
    expect(titles()).toEqual(['Purser']);
    await press('Undo').click();
    await expect.element(text(OFFER)).toBeVisible();
    expect(await employers()).toEqual([]);
  });

  /** Where its site is asked for, once its name alone hasn't found it. */
  const where = () => page.getByRole('textbox', { name: 'Its website or careers page' });
  async function notFound(typed = 'kelpline') {
    await userEvent.fill(role(), typed);
    await press('Look for them').click();
    await expect.element(where()).toBeVisible();
    asked = [];
  }
  const SITE = 'https://klp.example/';

  it('is said not to be found, with its site to paste in place of what was pressed', async () => {
    await showWith(job('1'));
    await notFound('purser at Kelpline');
    const none = 'fillfree couldn’t find Kelpline on the job boards it reads.';
    await expect.element(text(none)).toBeVisible();
    const why =
      'Its own site may lead to its jobs. Paste the address, and fillfree will look there.';
    await expect.poll(said).toBe(`${none} ${why}`);
    await expect.element(where()).toHaveFocus();
    expect(await employers()).toEqual([]);
    // Another's offered afresh.
    await userEvent.fill(role(), 'pellworm tides');
    await expect
      .element(text('If Pellworm Tides is a company, fillfree can look for its jobs.'))
      .toBeVisible();
    expect(where().elements()).toEqual([]);
    await userEvent.fill(role(), 'purser at Kelpline');
    await press('Clear search').click();
    await expect.poll(titles).toHaveLength(1);
  });

  it('is looked for on the site they paste, once the browser lets fillfree', async () => {
    postings.set(SITE, '<a href="https://jobs.ashbyhq.com/klp">Careers</a>');
    const answer = Promise.withResolvers<boolean>();
    browserSays = () => answer.promise;
    await showWith(job('1'));
    await notFound();
    const its = 'https://api.ashbyhq.com/posting-api/job-board/klp?includeCompensation=true';
    postings.set(its, { jobs: [{ id: '1', title: 'Purser', location: 'Ystad', isListed: true }] });
    await userEvent.type(where(), 'klp.example{Enter}');
    await expect.element(text('Looking on klp.example')).toBeVisible();
    await expect.element(press('Looking')).toHaveAttribute('data-pending', 'true');
    // Once, though “Enter” still works in the field.
    await userEvent.type(where(), '{Enter}');
    expect(allowed).toEqual(['klp.example']);
    expect(asked).toEqual([]);
    answer.resolve(true);
    await expect.poll(titles).toEqual(['Purser']);
    await expect.element(text('Kelpline added. Its one open job is in your list.')).toBeVisible();
    expect(await employers()).toEqual(['Kelpline']);
    await press('Undo').click();
    await expect.element(text(OFFER)).toBeVisible();
    expect(await employers()).toEqual([]);
  });

  it('takes them to its first job from the site they paste, unless they’ve gone on by then', async () => {
    listed('Purser');
    await showWith(job('1'));
    postings.set(SITE, '<a href="https://jobs.ashbyhq.com/kelpline">Careers</a>');
    for (const goOn of [undefined, () => userEvent.click(role())]) {
      // Its board is there only on its own site.
      postings.delete(ASHBY);
      await notFound();
      listed('Purser');
      const answer = Promise.withResolvers<boolean>();
      browserSays = () => answer.promise;
      await userEvent.type(where(), 'klp.example{Enter}');
      await expect.element(text('Looking on klp.example')).toBeVisible();
      await goOn?.();
      answer.resolve(true);
      await expect.element(text('Kelpline added. Its one open job is in your list.')).toBeVisible();
      await settled();
      expect(titles()).toEqual(['Purser']);
      const { activeElement: on } = document;
      const isOn = { first: on?.textContent === 'Purser', field: on === role().element() };
      expect(isOn).toEqual({ first: goOn === undefined, field: goOn !== undefined });
      await press('Undo').click();
      await expect.poll(() => db.jobs.count()).toBe(0);
      await settled();
    }
  });

  it('takes the focus to where its site is pasted only from what they pressed', async () => {
    await showWith(job('1'));
    await notFound();
    await expect.element(where()).toHaveFocus();
    // The same search typed again has it there again, and they're still typing.
    await userEvent.fill(role(), 'tidewater');
    await expect.element(press('Look for them')).toBeVisible();
    await userEvent.fill(role(), 'kelpline');
    await expect.element(where()).toBeVisible();
    await expect.element(role()).toHaveFocus();
    // Gone on to something else while it's looked for.
    const answer = Promise.withResolvers<undefined>();
    await userEvent.fill(role(), 'tidewater');
    held = answer.promise;
    await press('Look for them').click();
    await expect.element(text('Looking for Tidewater on the job boards')).toBeVisible();
    await userEvent.click(role());
    answer.resolve(undefined);
    await expect.element(where()).toBeVisible();
    await expect.element(role()).toHaveFocus();
  });

  it.each([
    ['KLP', 'kelpline', 'at KLP'],
    ['KLP', 'purser at Kelpline', 'purser at KLP'],
    // What they typed finds it.
    ['Kelpline AB', 'kelpline', 'kelpline'],
  ])('is shown by the name their feed has it by: %s for “%s”', async (company, typed, asks) => {
    listed('Purser');
    await showWith(job('1'));
    await settings.set('feedEmployers', [{ board: 'ashby', name: 'kelpline', company }]);
    await userEvent.fill(role(), typed);
    await press('Look for them').click();
    const added = `${company} added. Its one open job is in your list.`;
    await expect.element(text(added)).toBeVisible();
    await expect.element(role()).toHaveValue(asks);
    await expect.poll(titles).toEqual(['Purser']);
    await expect.poll(() => document.activeElement?.textContent).toBe('Purser');
  });

  it('isn’t asked for again once it’s found by another name on the site they pasted', async () => {
    await showWith(job('1'));
    await settings.set('feedEmployers', [{ board: 'ashby', name: 'klp', company: 'KLP' }]);
    postings.set(SITE, '<a href="https://jobs.ashbyhq.com/klp">Careers</a>');
    const its = 'https://api.ashbyhq.com/posting-api/job-board/klp?includeCompensation=true';
    postings.set(its, { jobs: [{ id: '1', title: 'Purser', location: 'Ystad', isListed: true }] });
    await notFound();
    const answer = Promise.withResolvers<boolean>();
    browserSays = () => answer.promise;
    await userEvent.type(where(), 'klp.example{Enter}');
    await expect.element(text('Looking on klp.example')).toBeVisible();
    await userEvent.click(role());
    answer.resolve(true);
    await expect.element(text('KLP added. Its one open job is in your list.')).toBeVisible();
    // They've gone back to what they typed, which is theirs to change.
    await expect.element(role()).toHaveValue('kelpline');
    await expect.element(text(OFFER)).toBeVisible();
    expect(where().elements()).toEqual([]);
  });

  it('says what goes in the field where “Look there” is pressed with nothing in it', async () => {
    await showWith(job('1'));
    await notFound();
    await press('Look there').click();

    await expect.element(where()).toHaveFocus();
    await expect
      .element(where())
      .toHaveAccessibleDescription('Paste its address as your browser shows it.');
    expect(asked).toEqual([]);
  });

  it('keeps the field its width with no connection, and says over it that the look needs one', async () => {
    await showWith(job('1'));
    await notFound();
    const wide = () => where().element().getBoundingClientRect().width;
    const before = wide();
    try {
      goOnline(false);
      await expect
        .element(press('Look there'))
        .toHaveAccessibleDescription('This works once you’re back online.');
      expect(wide()).toBe(before);
    } finally {
      backOnline();
    }
  });

  it('is looked for by its page on a job board with nothing asked of the browser', async () => {
    await showWith(job('1'));
    await notFound();
    await userEvent.fill(where(), 'https://jobs.lever.co/klp');
    await press('Look there').click();
    await expect.element(text('Lever has no employer at that address.')).toBeVisible();
    expect(asked).toEqual(['https://api.lever.co/v0/postings/klp?mode=json']);
    expect(allowed).toEqual([]);
    expect(page.getByRole('link', { name: /^Open/ }).elements()).toEqual([]);
  });

  it('reads nothing where they say no to the browser, and says how to say yes', async () => {
    browserSays = () => Promise.resolve(false);
    await showWith(job('1'));
    await notFound();
    await userEvent.fill(where(), 'klp.example');
    await press('Look there').click();
    const no = 'You didn’t allow klp.example.';
    await expect.element(text(no)).toBeVisible();
    // Said once, by itself: the line that says what the search found says nothing meanwhile.
    const aloud = `${no} fillfree hasn’t looked there. To look, try again and say yes when your browser asks.`;
    await expect.element(page.getByRole('status').filter({ hasText: aloud })).toBeInTheDocument();
    await expect.poll(said).toBe('');
    expect(asked).toEqual([]);
    // What they pasted is there to try again with.
    await expect.element(where()).toHaveValue('klp.example');
    postings.set(SITE, 'We sail at dawn.');
    browserSays = () => Promise.resolve(true);
    await press('Look there').click();
    await expect
      .element(text('klp.example doesn’t lead to a job board fillfree reads.'))
      .toBeVisible();
    const open = page.getByRole('link', { name: 'Open klp.example' });
    await expect.element(open).toHaveAttribute('href', SITE);
    // Only once it’s been read and leads nowhere.
    browserSays = () => Promise.resolve(false);
    await press('Look there').click();
    await expect.element(text(no)).toBeVisible();
    expect(open.elements()).toEqual([]);
  });

  it('says so where what they paste is no site, and asks nothing', async () => {
    await showWith(job('1'));
    await notFound();
    await userEvent.fill(where(), 'Kelpline Ports');
    await press('Look there').click();
    const wrong = 'That isn’t a company’s website. Paste its address as your browser shows it.';
    await expect.element(page.getByRole('alert')).toHaveTextContent(wrong);
    await expect.element(where()).toHaveAccessibleDescription(wrong);
    expect([allowed, asked]).toEqual([[], []]);
    await userEvent.type(where(), '!');
    expect(page.getByRole('alert').elements()).toEqual([]);
  });

  it.each([
    ['its site can’t be read', () => Promise.resolve(true), /E319/],
    ['the browser can’t ask', () => Promise.reject(new Error('No press.')), /E315/],
  ])('says so where %s', async (_, says, code) => {
    browserSays = says;
    await showWith(job('1'));
    await notFound();
    const restore = setLogSink(() => undefined);
    onTestFinished(() => {
      restore();
    });
    await userEvent.fill(where(), 'klp.example');
    await press('Look there').click();
    await expect.element(page.getByText(code)).toBeVisible();
    await expect.element(text('fillfree hasn’t found Kelpline yet.')).toBeVisible();
    await expect.element(where()).toBeVisible();
  });

  it('has its site to paste after the last of a few jobs too', async () => {
    await showWith(job('1', { title: 'Kelpline Fitter' }));
    await notFound();
    await expect.poll(titles).toEqual(['Kelpline Fitter']);
    await expect
      .element(page.getByText(/^Its own site may lead to its jobs\. Paste the address/))
      .toBeVisible();
    await userEvent.fill(where(), SITE);
    postings.set(SITE, '<a href="https://jobs.ashbyhq.com/kelpline">Careers</a>');
    listed('Purser');
    await press('Look there').click();
    await expect.poll(() => titles().toSorted()).toEqual(['Kelpline Fitter', 'Purser']);
  });

  it('is read out as it’s looked for, on a page that opened with the search, and not before', async () => {
    history.replaceState(null, '', '#/jobs?role=kelpline');
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1')] });
    show({ emptyBoardOf: () => Promise.resolve(undefined) });
    await expect.element(text(OFFER)).toBeVisible();
    // Longer than what's said waits to be.
    await new Promise((done) => {
      setTimeout(done, 900);
    });
    expect(said()).toBe('');
    await press('Look for them').click();
    const none = 'fillfree couldn’t find Kelpline on the job boards it reads.';
    await expect.element(text(none)).toBeVisible();
    await expect.poll(said).toMatch(none);
  });

  it('says so where the boards can’t be reached, and can be asked again', async () => {
    listed('Purser');
    const offline = Promise.withResolvers<undefined>();
    held = offline.promise;
    await showWith(job('1'));
    await userEvent.fill(role(), 'kelpline');
    await press('Look for them').click();
    offline.reject(new TypeError('Failed to fetch'));
    await expect.element(page.getByRole('alert')).toMatchTextContent(/couldn’t be reached/);
    await expect.element(page.getByText(/E317/)).toBeVisible();
    held = undefined;
    await press('Look for them').click();
    await expect.poll(titles).toEqual(['Purser']);
    expect(page.getByText(/E317/).elements()).toEqual([]);
  });

  it('says so where it’s found and can’t be kept', async () => {
    listed('Purser');
    await showWith(job('1'));
    const full = Array.from({ length: 500 }, (_, at) => ({
      ...{ board: 'lever' as const, name: `pilot-${String(at)}`, company: 'Pilot & Söner' },
    }));
    await settings.set('feedEmployers', full);
    await userEvent.fill(role(), 'kelpline');
    const restore = setLogSink(() => undefined);
    await press('Look for them').click();
    await expect.element(page.getByText(/E318/)).toBeVisible();
    restore();
    expect(await db.jobs.count()).toBe(0);
  });

  it('is said to have nothing on its board, where that’s so', async () => {
    listed();
    await showWith(job('1'));
    await userEvent.fill(role(), 'kelpline');
    await press('Look for them').click();
    await expect.element(text('Kelpline has nothing on its job board right now.')).toBeVisible();
    await expect.element(text('Kelpline added to your feed.')).toBeInTheDocument();
    expect(await employers()).toEqual(['Kelpline']);
    await press('Undo').click();
    await expect.element(text(OFFER)).toBeVisible();
    expect(await employers()).toEqual([]);
    // They’re not taken to the first of the jobs there are once they look at those.
    await userEvent.fill(role(), '');
    await expect.poll(titles).toEqual(['Software Engineer 1']);
    await settled();
    expect(document.activeElement).toBe(role().element());
  });

  it('isn’t offered beside a few jobs once its board is known to be empty', async () => {
    listed();
    await showWith(job('1', { title: 'Kelpline Fitter' }));
    await userEvent.fill(role(), 'kelpline');
    await expect.element(text(OFFER)).toBeVisible();
    // What’s offered beside what’s found isn’t read out.
    await expect.poll(said).toBe('1 of 1 job');
    await press('Look for them').click();
    const empty = 'Kelpline has nothing on its job board right now.';
    await expect.element(text(empty)).toBeVisible();
    expect(press('Look for them').elements()).toEqual([]);
    root?.unmount();

    history.replaceState(null, '', '#/jobs');
    show({ emptyBoardOf: () => Promise.resolve('Kelpline') });
    await expect.poll(titles).toEqual(['Kelpline Fitter']);
    await userEvent.fill(role(), 'kelpline');
    await expect.element(text(empty)).toBeVisible();
    expect(press('Look for them').elements()).toEqual([]);
  });

  it('isn’t offered while there are jobs in other countries to look at, or to come', async () => {
    const fitter = (id: string, country: string) =>
      job(id, { title: `Kelpline Fitter ${id}`, places: [country], countries: [country] });
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [fitter('1', 'SE')], DE: [fitter('2', 'DE')] });
    show({ emptyBoardOf: () => Promise.resolve(undefined) });
    await expect.poll(titles).toEqual(['Kelpline Fitter 1']);
    await userEvent.fill(role(), 'kelpline');
    await expect.element(text('1 more in another country.')).toBeVisible();
    await settled();
    expect(press('Look for them').elements()).toEqual([]);
    root?.unmount();

    history.replaceState(null, '', '#/jobs');
    await settings.set('boardPlaces', ['SE', 'DE']);
    await kept(3000, { SE: [fitter('1', 'SE')], DE: [fitter('2', 'DE')] }, ['SE']);
    came = () => new Promise(() => undefined);
    show({ emptyBoardOf: () => Promise.resolve(undefined) });
    await expect.poll(titles).toEqual(['Kelpline Fitter 1']);
    await userEvent.fill(role(), 'kelpline');
    await settled();
    expect(titles()).toEqual(['Kelpline Fitter 1']);
    expect(press('Look for them').elements()).toEqual([]);
  });

  it('is offered after the last of a few jobs with the word in them', async () => {
    listed('Purser');
    await showWith(job('1', { title: 'Kelpline Fitter' }), job('2'));
    await userEvent.fill(role(), 'kelpline');
    await expect.poll(titles).toEqual(['Kelpline Fitter']);
    await expect.element(text(OFFER)).toBeVisible();
    await press('Look for them').click();
    await expect.poll(() => titles().toSorted()).toEqual(['Kelpline Fitter', 'Purser']);

    // Not of a job's title, nor of words that only the filters leave none for.
    await userEvent.fill(role(), 'software engineer');
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    expect(press('Look for them').elements()).toEqual([]);
  });

  it('isn’t offered where the rest of the search leaves none, nor before it’s known whether its board is empty', async () => {
    await showWith(job('1', { title: 'Kelpline Fitter' }));
    await userEvent.fill(role(), 'kelpline');
    await expect.element(text(OFFER)).toBeVisible();
    await userEvent.fill(page.getByRole('textbox', { name: 'Where' }), 'Pellworth');
    await expect.element(text('Try fewer words, or fewer filters.')).toBeVisible();
    root?.unmount();

    history.replaceState(null, '', '#/jobs');
    const known = Promise.withResolvers<undefined>();
    show({ emptyBoardOf: () => known.promise });
    await expect.poll(titles).toEqual(['Kelpline Fitter']);
    await userEvent.fill(role(), 'lamplighter');
    await expect.element(text('Try fewer words, or fewer filters.')).toBeVisible();
    known.resolve(undefined);
    await expect
      .element(text('If Lamplighter is a company, fillfree can look for its jobs.'))
      .toBeVisible();
  });
});

describe('the countries their jobs are in, on the Jobs page', () => {
  it('are all of them from the first look, listed as they come with nothing asked', async () => {
    const places = { SE: [job('1'), job('2')], DE: [job('3')] };
    await settings.set('workIn', ['SE']);
    let arrive: ((come?: readonly string[]) => Promise<void>) | undefined;
    came = () =>
      new Promise((resolve) => {
        arrive = async (come) => {
          await kept(2000, places, come);
          if (come === undefined) resolve(true);
        };
      });
    const seen = new Set<string>();
    const watching = new MutationObserver(() => {
      if (page.getByText('no jobs yet.', { exact: true }).elements().length > 0) seen.add('none');
      if (list().elements().length > 0 && rowsHeld() > 0) seen.add('both');
    });
    watching.observe(document.body, { childList: true, subtree: true });
    try {
      show();
      await expect.element(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible();
      expect(rowsHeld()).toBeGreaterThan(0);
      await expect.poll(() => arrive).toBeDefined();
      // The background brings the ones they can work in first, and says how many there'll be.
      await arrive?.(['SE']);
      tell({ SE: [2000, 1], DE: [6000, 0] });
      await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 2']);
      const counted = (words: string) => page.getByRole('banner').getByText(words);
      await expect.element(counted('2,000 jobs and counting.')).toBeVisible();
      tell({ SE: [2000, 1], DE: [6000, 0.5] });
      await expect.element(counted('5,000 jobs and counting.')).toBeVisible();
      await expect.element(page.getByText(/^\d jobs?$|you well|scored/)).not.toBeInTheDocument();
      tell({ SE: [2000, 1], DE: [6000, 1] });
      await expect.element(counted('8,000 jobs, all here.')).toBeVisible();

      await arrive?.();
      await expect.poll(titles).toHaveLength(3);
      await expect.element(counted('all here.')).not.toBeInTheDocument();
      await expect.element(page.getByText('3 jobs', { exact: true })).toBeVisible();
      await expect.element(page.getByText(/^Of 3 jobs in all countries, /)).toBeVisible();
      expect([...seen]).toEqual([]);
    } finally {
      watching.disconnect();
    }
    // It's asked for once, and what they see isn't kept as a choice of theirs.
    expect(asks).toBe(1);
    expect(await settings.get('boardPlaces')).toBeNull();
  });

  it('join the list once, when the last are here, with what’s being typed left alone', async () => {
    await settings.set('workIn', ['SE']);
    const places = { SE: [job('2')], DE: [job('3')], FR: [job('4')] };
    let last: (() => void) | undefined;
    came = () =>
      new Promise((resolve) => {
        last = () => {
          resolve(true);
        };
      });
    await kept(2000, places, ['SE']);
    // Said of an earlier download, and nothing of this one yet.
    tell({ SE: [2000, 1], DE: [6000, 1], FR: [1000, 1] });
    show();
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    await expect.element(page.getByText('all here.')).not.toBeInTheDocument();
    tell({ SE: [2000, 0], DE: [6000, 0], FR: [1000, 0] });
    await expect.element(page.getByText('all here.')).not.toBeInTheDocument();
    await expect.element(page.getByText(/ and counting\./)).not.toBeInTheDocument();
    tell({ SE: [2000, 1], DE: [6000, 0], FR: [1000, 0] });
    await expect.element(page.getByText('2,000 jobs and counting.')).toBeVisible();
    const rest = page.getByText(/^The rest join the list once they’re all here\./);
    await expect.element(rest).toBeVisible();
    const role = page.getByRole('textbox', { name: 'Role or company' });
    await role.click();

    await kept(2000, places, ['SE', 'DE']);
    await new Promise((settle) => setTimeout(settle, 300));
    expect(titles()).toEqual(['Software Engineer 2']);
    await kept(2000, places);
    await new Promise((settle) => setTimeout(settle, 300));
    expect(titles()).toEqual(['Software Engineer 2']);
    tell({ SE: [2000, 1], DE: [6000, 1], FR: [1000, 1] });
    await expect.element(page.getByText('Putting the ones that fit you best first.')).toBeVisible();
    await expect.element(rest).not.toBeInTheDocument();
    last?.();
    await expect.poll(titles).toHaveLength(3);
    await expect.element(page.getByText('3 fit you well.')).toBeVisible();
    await expect.element(role).toHaveFocus();
  });

  it('join it once where they’ve said nowhere they can work, or a job is open to several', async () => {
    const places = {
      SE: [job('2')],
      DE: [job('3', { countries: ['DE'] })],
      several: [job('4', { countries: ['SE', 'DE'] })],
    };
    for (const workIn of [[], ['SE']]) {
      await settings.set('workIn', workIn);
      let last: (() => void) | undefined;
      came = () =>
        new Promise((resolve) => {
          last = () => {
            resolve(true);
          };
        });
      await kept(2000, places, ['SE'], { lacksSeveral: true });
      show();
      await expect.poll(titles).toEqual(['Software Engineer 2']);
      await kept(3000, places, ['SE', 'DE'], { lacksSeveral: true });
      await new Promise((settle) => setTimeout(settle, 300));
      expect(titles(), workIn.join()).toEqual(['Software Engineer 2']);
      await kept(4000, places);
      last?.();
      await expect.poll(titles).toHaveLength(3);
      root?.unmount();
      document.body.replaceChildren();
    }
  });

  it.each([
    ['the EU, with one of its countries here', ['EU'], ['everywhere']],
    ['a country left out and one that’s here', ['SE', 'DE'], ['everywhere', 'but:SE']],
  ])('join it once where they can work in %s', async (_, workIn, chosen) => {
    await settings.set('workIn', workIn);
    await settings.set('boardPlaces', chosen);
    const places = {
      DE: [job('2', { countries: ['DE'] })],
      FR: [job('3', { countries: ['FR'] })],
      SE: [job('4')],
      NO: [job('5', { countries: ['NO'] })],
    };
    let last: (() => void) | undefined;
    came = () =>
      new Promise((resolve) => {
        last = () => {
          resolve(true);
        };
      });
    await kept(2000, places, ['DE']);
    show();
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    await kept(3000, places, ['DE', 'FR']);
    await new Promise((settle) => setTimeout(settle, 300));
    expect(titles()).toEqual(['Software Engineer 2']);
    await kept(4000, places);
    last?.();
    await expect.poll(titles).toHaveLength(chosen.length === 1 ? 4 : 3);
  });

  it('are listed as the first of them come, beside the feed’s, where they’ve said nowhere they can work', async () => {
    const places = {
      SE: [job('2')],
      DE: [job('3', { countries: ['DE'] })],
      FR: [job('4', { countries: ['FR'] })],
    };
    await keepSame();
    came = () => new Promise(() => undefined);
    await kept(1000, places, []);
    show();
    await expect.poll(titles).toEqual(['Software Engineer 1']);
    await kept(2000, places, ['SE']);
    await expect.poll(titles).toContain('Software Engineer 2');
    await kept(3000, places, ['SE', 'DE']);
    await new Promise((settle) => setTimeout(settle, 300));
    expect(titles()).not.toContain('Software Engineer 3');
  });

  it('are only counted where they’re to be newest first, with nothing of how they fit', async () => {
    history.replaceState(null, '', '#/jobs?order=newest');
    came = () => new Promise(() => undefined);
    await kept(2000, { SE: [job('2')], DE: [job('3')] }, ['SE']);
    show();
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    tell({ SE: [2000, 1], DE: [6000, 1] });
    await expect.element(page.getByText('8,000 jobs, all here.')).toBeVisible();
    await expect.element(page.getByText(/fit you best|The rest join/)).not.toBeInTheDocument();
  });

  it('say nothing of ones that came before, where they’ve just chosen every country', async () => {
    const places = { SE: [job('2')], DE: [job('3')] };
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, places, ['SE']);
    show();
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    tell({ SE: [2000, 1] });
    came = () => new Promise(() => undefined);
    await settings.set('boardPlaces', ['everywhere']);
    await expect.element(page.getByText('In Sweden', { exact: false })).not.toBeInTheDocument();
    await new Promise((settle) => setTimeout(settle, 300));
    await expect.element(page.getByText(/all here\.|and counting\./)).not.toBeInTheDocument();
    tell({ SE: [2000, 1], DE: [6000, 0.5] });
    await expect.element(page.getByText('5,000 jobs and counting.')).toBeVisible();
  });

  it('count a search’s own under the head’s, with no pages of them until all are here', async () => {
    const many = (from: number, over: Partial<BoardJob> = {}) =>
      Array.from({ length: 30 }, (_, index) => job(String(from + index), over));
    const inKiel = { places: ['Kiel'], countries: ['DE'] };
    const places = { SE: many(1), DE: many(101, inKiel), FR: many(201, { countries: ['FR'] }) };
    await kept(2000, places, ['SE']);
    came = () => new Promise(() => undefined);
    show();
    await expect.poll(titles).toHaveLength(25);
    await expect.element(page.getByText(/Page 1/)).not.toBeInTheDocument();
    const [role, where] = ['Role or company', 'Where'].map((name) =>
      page.getByRole('textbox', { name }),
    );
    if (role === undefined || where === undefined) throw new Error('There’s no search.');
    // Looked for in a country that's here, all of them are.
    await where.fill('Sweden');
    await expect.element(page.getByText('30 jobs', { exact: true })).toBeVisible();
    await expect.element(page.getByText(/Page 1/)).not.toBeInTheDocument();
    // In one that isn't, there's nothing to count yet, and what comes of it is shown as it does.
    await where.fill('Germany');
    await expect.poll(rowsHeld).toBeGreaterThan(0);
    await expect.element(page.getByText(/\d jobs?( so far)?$/)).not.toBeInTheDocument();
    await kept(2000, places, ['SE', 'DE']);
    await expect.poll(titles).toHaveLength(25);
    await expect.element(page.getByText('30 jobs', { exact: true })).toBeVisible();
    // And in all of them, those found are only so far.
    await where.fill('');
    await role.fill('engineer');
    await expect.element(page.getByText('60 jobs so far', { exact: true })).toBeVisible();
    await expect.element(page.getByText(/Page 1/)).not.toBeInTheDocument();
  });

  it('come under what the feed has already, which stays', async () => {
    await fromFeed(NOW - 2 * HOUR);
    came = async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await kept(2000, { SE: [job('1')] });
      return true;
    };
    show();
    await expect.poll(titles).toEqual(['Fleet Planner']);
    await expect.poll(titles).toHaveLength(2);
    await expect.element(page.getByText(/in all countries, and from your feed/)).toBeVisible();
  });

  it('are all of them wherever they can work or live, until they choose some', async () => {
    await kept(2000, { SE: [job('1')], DE: [job('2')] });
    inUse = Profile.parse({ ...PROFILE, contact: { location: { country: 'Sweden' } } });
    await settings.set('workIn', ['SE']);
    show();
    await expect.poll(titles).toHaveLength(2);
    await page.getByRole('button', { name: 'all countries' }).click();
    await expect
      .element(page.getByRole('option', { name: /^Everywhere/ }))
      .toHaveAttribute('aria-selected', 'true');
    await page.getByRole('option', { name: /^Everywhere/ }).click();
    await page.getByRole('option', { name: /^Germany/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.poll(titles).toEqual(['Software Engineer 2']);
    expect(await settings.get('boardPlaces')).toEqual(['DE']);
  });

  it('say where they couldn’t be had, and try again', async () => {
    came = () => Promise.resolve(false);
    show();
    await expect.element(page.getByText(/^The job board couldn’t be reached/)).toBeVisible();
    await expectReportIt('E611', 'jobs');
    await expect
      .element(page.getByText('Your first jobs land here after the next read.'))
      .toBeVisible();
    came = async () => {
      await kept(2000, { SE: [job('1')] });
      return true;
    };
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(titles).toEqual(['Software Engineer 1']);
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    expect(document.activeElement?.tagName).toMatch(/^H[1-3]$/u);
  });

  it('stay off where they turned the board off, which it says where to undo', async () => {
    await kept(2000, { SE: [job('1')] });
    await fromFeed(NOW);
    show();
    await expect.poll(titles).toHaveLength(2);
    await page.getByRole('button', { name: 'all countries', exact: true }).click();
    await page.getByRole('option', { name: /^Everywhere/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect
      .element(
        page.getByText('You can turn the job board on in Settings, under Jobs and reminders.'),
      )
      .toBeVisible();
    await expect.poll(titles).toEqual(['Fleet Planner']);
    expect(await settings.get('boardPlaces')).toEqual([]);
    // The background lets what's here go.
    expect(asks).toBe(1);
    root?.unmount();
    document.body.innerHTML = '';
    show();
    await expect.poll(titles).toEqual(['Fleet Planner']);
    expect(asks).toBe(1);
  });

  it('names them in the head, and changes them there, with the list as it was until a new one’s jobs come', async () => {
    const places = { SE: [job('1')], DE: [job('2')] };
    await kept(2000, places, ['SE']);
    await settings.set('boardPlaces', ['SE']);
    came = () => Promise.resolve(false);
    show();
    await expect.poll(titles).toEqual(['Software Engineer 1']);
    // With none of the feed's, it isn't named.
    const where = page.getByRole('button', { name: 'Sweden', exact: true });
    await expect.element(page.getByText(/^Of 1 job in Sweden, scored out of 100/)).toBeVisible();
    await where.click();
    await expect.element(page.getByRole('combobox', { name: 'Find a country' })).toHaveFocus();
    await page.getByRole('option', { name: /^Germany/ }).click();
    expect(await settings.get('boardPlaces')).toEqual(['SE']);
    await page.getByRole('button', { name: 'Done' }).click();

    await expect.element(page.getByText(/^The job board couldn’t be reached/)).toBeVisible();
    await expectReportIt('E611', 'jobs');
    expect(await settings.get('boardPlaces')).toEqual(['SE', 'DE']);
    expect(titles()).toEqual(['Software Engineer 1']);
    // Still the one its jobs are in, and the one way to change them.
    await expect.element(where).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Change countries' }))
      .not.toBeInTheDocument();
    let arrive: (() => void) | undefined;
    came = async () => {
      await new Promise<void>((resolve) => {
        arrive = resolve;
      });
      await kept(2000, places);
      return true;
    };
    await page.getByRole('button', { name: 'Try again' }).click();
    const both = page.getByRole('button', { name: 'Sweden and Germany' });
    await expect.element(both).toBeVisible();
    // They'd change them again from where they are.
    (both.element() as HTMLElement).focus();
    expect(titles()).toEqual(['Software Engineer 1']);
    await expect.element(page.getByText(/^1 job$|you well|scored/)).not.toBeInTheDocument();
    await expect.poll(() => arrive).toBeDefined();
    arrive?.();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Software Engineer 2']);
    await expect.element(page.getByText(/^Of 2 jobs in Sweden and Germany, /)).toBeVisible();
    await expect.element(both).toHaveFocus();
  });

  it('gives the way back from a country that couldn’t come, taken in place of the one listed', async () => {
    await kept(2000, { SE: [job('1')], DE: [job('2')] }, ['SE']);
    await settings.set('boardPlaces', ['SE']);
    await fromFeed(NOW);
    came = () => Promise.resolve(false);
    show();
    await page.getByRole('button', { name: 'Sweden', exact: true }).click();
    await page.getByRole('option', { name: /^Sweden/ }).click();
    await page.getByRole('option', { name: /^Germany/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.element(page.getByText(/^The job board couldn’t be reached/)).toBeVisible();
    await expect.poll(titles).toEqual(['Fleet Planner']);

    await page.getByRole('button', { name: 'Change countries' }).click();
    await page.getByRole('option', { name: /^Germany/ }).click();
    await page.getByRole('option', { name: /^Sweden/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.poll(titles).toEqual(['Software Engineer 1', 'Fleet Planner']);
    await expect.element(page.getByRole('button', { name: 'Sweden', exact: true })).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Change countries' }))
      .not.toBeInTheDocument();
  });

  describe('the jobs in countries they don’t look in', () => {
    const inKiel = { places: ['Kiel'], countries: ['DE'] };
    const places = { SE: [job('1')], DE: [job('2', inKiel), job('3', inKiel)] };
    const where = () => page.getByRole('textbox', { name: 'Where' });
    const role = () => page.getByRole('textbox', { name: 'Role or company' });
    const showThem = () => page.getByRole('button', { name: 'Show them' });
    beforeEach(async () => {
      await settings.set('boardPlaces', ['SE']);
      history.replaceState(null, '', '#/jobs?order=newest');
    });

    it('are found by where they are, out of every one there is, with nothing to add first', async () => {
      await kept(2000, places);
      show();
      await expect.poll(titles).toEqual(['Software Engineer 1']);
      await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();
      for (const [said, wanted] of [
        ['Germany', ['Software Engineer 2', 'Software Engineer 3']],
        ['kiel', ['Software Engineer 2', 'Software Engineer 3']],
        ['Sweden', ['Software Engineer 1']],
      ] as const) {
        await where().fill(said);
        await expect.poll(titles).toEqual(wanted);
        const count = `${String(wanted.length)} of 3 jobs`;
        await expect.element(page.getByText(count, { exact: true }).first()).toBeVisible();
        await expect.element(page.getByText(/^Getting|other countr/)).not.toBeInTheDocument();
      }
      expect(await settings.get('boardPlaces')).toEqual(['SE']);
      // The head is of the countries they look in still.
      await expect.element(page.getByRole('button', { name: 'Sweden', exact: true })).toBeVisible();
    });

    it('are told of after a search’s last page, and shown with the rest', async () => {
      await kept(2000, places);
      show();
      await expect.poll(titles).toEqual(['Software Engineer 1']);
      await expect.element(page.getByText(/more in other countr/)).not.toBeInTheDocument();
      await role().fill('software');

      const more = page.getByText('2 more in other countries.', { exact: true });
      await expect.element(more).toBeVisible();
      // Read out with what was found.
      await expect
        .element(page.getByText('1 of 1 job. 2 more in other countries'))
        .toHaveAttribute('role', 'status');
      await showThem().click();
      await expect.poll(titles).toHaveLength(3);
      await expect.element(where()).toHaveValue('All countries');
      await expect.element(role()).toHaveValue('software');
      await expect.element(page.getByText('3 of 3 jobs', { exact: true }).first()).toBeVisible();
      await expect.element(more).not.toBeInTheDocument();
      // They go on from the first of them.
      await expect.poll(() => document.activeElement?.textContent).toBe(titles()[0]);
    });

    it('are told of as each search has them, and never as the one before did', async () => {
      await kept(2000, { ...places, DE: [job('4', { ...inKiel, title: 'Cook' }), ...places.DE] });
      const seen = new Set<string>();
      const watching = new MutationObserver(() => {
        for (const each of document.querySelectorAll('p')) {
          if (each.textContent.includes(' more in ')) seen.add(each.textContent);
        }
      });
      watching.observe(document.body, { childList: true, subtree: true, characterData: true });
      try {
        show();
        await expect.poll(titles).toEqual(['Software Engineer 1']);
        // There are three in all, before anything's looked for.
        await role().fill('software engineer');
        await expect.element(page.getByText('2 more in other countries.')).toBeVisible();
        expect([...seen]).toEqual(['2 more in other countries.']);
      } finally {
        watching.disconnect();
      }
    });

    it('are where a company’s own are shown, where it has none in theirs', async () => {
      await kept(2000, { SE: [], DE: places.DE });
      await new JobsRepository(db).keep({
        ...{ source: 'lever', sourceId: 'harbour-ferries/9', company: 'Harbour Ferries' },
        title: 'Planner for Northwind Freight',
        listing: 'https://jobs.lever.co/harbour-ferries/9',
      });
      show();
      await role().fill('northwind freight');
      await expect.element(page.getByText('Northwind Freight has 2 jobs open.')).toBeVisible();
      await expect.poll(titles).toEqual(['Planner for Northwind Freight']);
      await page.getByRole('button', { name: 'Show only theirs' }).click();
      await expect.poll(titles).toEqual(['Software Engineer 2', 'Software Engineer 3']);
      await expect.element(role()).toHaveValue('at Northwind Freight');
      await expect.element(where()).toHaveValue('All countries');
      await expect.poll(() => document.activeElement?.textContent).toBe(titles()[0]);
    });

    it('wait for the last page to be told of', async () => {
      const many = Array.from({ length: 30 }, (_, at) => job(String(at + 10)));
      await kept(2000, { SE: many, DE: [job('2', inKiel)] });
      show();
      await role().fill('software');
      await expect.element(page.getByText('30 of 30 jobs', { exact: true }).first()).toBeVisible();
      await expect.poll(titles).toHaveLength(25);
      const more = page.getByText('1 more in another country.', { exact: true });
      await expect.element(more).not.toBeInTheDocument();
      await page.getByRole('link', { name: '2', exact: true }).click();
      await expect.poll(titles).toHaveLength(5);
      await expect.element(more).toBeVisible();
    });

    it('take the list’s place where there’s none in theirs, the way of working kept', async () => {
      await kept(2000, { ...places, DE: [job('2', { ...inKiel, title: 'Cook', remote: true })] });
      show();
      await expect.poll(titles).toEqual(['Software Engineer 1']);
      await role().fill('cook');
      await where().fill('Remote');

      await expect.element(page.getByText('No jobs in Sweden match this search.')).toBeVisible();
      await expect.element(page.getByText('1 in another country does.')).toBeVisible();
      await expect.element(page.getByRole('button', { name: 'Clear search' })).toBeVisible();
      await expect
        .element(page.getByText('No jobs in Sweden match this search. 1 in another country does.'))
        .toHaveAttribute('role', 'status');
      await showThem().click();
      await expect.poll(titles).toEqual(['Cook']);
      await expect.element(where()).toHaveValue('Remote, All countries');

      // Where there's none in any, it's as it was.
      await role().fill('zebra');
      await expect.element(page.getByText('No jobs match this search.').first()).toBeVisible();
      await expect.element(showThem()).not.toBeInTheDocument();
    });

    it('are all there is to list where their own have none', async () => {
      await settings.set('boardPlaces', ['SE', 'IS']);
      await kept(2000, { DE: places.DE });
      show();
      await expect.element(page.getByText('No jobs in your countries right now.')).toBeVisible();
      await expect.element(page.getByText('There are 2 in other countries.')).toBeVisible();
      // The head has the way to change them.
      await expect
        .element(page.getByText('There are none in Sweden and Iceland right now.'))
        .toBeVisible();
      await expect
        .element(page.getByRole('button', { name: 'Clear search' }))
        .not.toBeInTheDocument();
      await showThem().click();
      await expect.poll(titles).toHaveLength(2);
    });

    it('are listed with a profile in use too, where their own have none', async () => {
      history.replaceState(null, '', '#/jobs');
      await settings.set('boardPlaces', ['IS']);
      await kept(2000, { DE: places.DE });
      show();
      await showThem().click();
      await expect.poll(titles).toHaveLength(2);
      await expect.element(page.getByRole('button', { name: /^Newest first/ })).toBeVisible();
    });

    it('are waited for beside a country that’s here', async () => {
      const inLyon = job('5', { places: ['Lyon'], countries: ['FR'] });
      await kept(2000, { ...places, FR: [inLyon] }, ['SE', 'DE']);
      came = () => new Promise(() => undefined);
      show();
      await expect.poll(titles).toEqual(['Software Engineer 1']);
      for (const said of ['Lyon or Germany', 'everywhere or Germany', 'remote or Germany']) {
        await where().fill(said);
        await expect.element(page.getByText(/^\d jobs so far$/)).toBeVisible();
        await where().fill('Germany');
        await expect.poll(titles).toEqual(['Software Engineer 2', 'Software Engineer 3']);
        await expect.element(page.getByText(/so far$/)).not.toBeInTheDocument();
      }
    });

    it('are waited for only by a search that looks there, and shown as they come', async () => {
      await kept(2000, places, ['SE']);
      let arrive: ((came: boolean) => void) | undefined;
      came = async () => {
        const all = await new Promise<boolean>((resolve) => {
          arrive = resolve;
        });
        if (all) await kept(2000, places);
        return all;
      };
      show();
      await expect.poll(titles).toEqual(['Software Engineer 1']);
      await expect.poll(() => arrive).toBeDefined();
      expect(rowsHeld()).toBe(0);

      await where().fill('Germany');
      await expect.poll(rowsHeld).toBe(3);
      // Past when it would be said: the words before it go for a moment first, whatever follows.
      await new Promise((resolve) => setTimeout(resolve, 900));
      await expect.element(page.getByText(/match this search/)).not.toBeInTheDocument();
      // A town could be in any of them.
      await where().fill('Kiel');
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(rowsHeld()).toBe(3);
      await where().fill('Sweden');
      await expect.poll(titles).toEqual(['Software Engineer 1']);
      expect(rowsHeld()).toBe(0);
      await where().fill('Germany');
      await expect.poll(rowsHeld).toBe(3);

      arrive?.(true);
      await expect.poll(titles).toEqual(['Software Engineer 2', 'Software Engineer 3']);
      expect(rowsHeld()).toBe(0);
    });

    it('are said to be out of reach only to a search that looks there', async () => {
      await kept(2000, places, ['SE']);
      came = () => Promise.resolve(false);
      show();
      await expect.poll(titles).toEqual(['Software Engineer 1']);
      const unreached = page.getByText(/^The job board couldn’t be reached/);
      await expect.element(unreached).not.toBeInTheDocument();
      await where().fill('Germany');
      await expect.element(unreached).toBeVisible();
      expect(rowsHeld()).toBe(0);
      await expect.element(page.getByText('No jobs match this search.').first()).toBeVisible();

      came = async () => {
        await kept(2000, places);
        return true;
      };
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect.poll(titles).toEqual(['Software Engineer 2', 'Software Engineer 3']);
      await expect.element(unreached).not.toBeInTheDocument();
    });
  });

  it('says where there are no jobs at all, with the way to other countries', async () => {
    await kept(2000, { SE: [] });
    await settings.set('boardPlaces', ['IS']);
    show();
    await expect.element(page.getByText('No jobs in Iceland right now.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Change countries' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Show them' })).not.toBeInTheDocument();
  });

  it('says where the countries chosen have none, with the way to change them', async () => {
    await kept(2000, { SE: [job('1')] });
    await settings.set('boardPlaces', ['IS']);
    show();
    await expect.element(page.getByText('No jobs in Iceland right now.')).toBeVisible();
    await expect.element(page.getByText('There is 1 in another country.')).toBeVisible();
    await page.getByRole('button', { name: 'Iceland', exact: true }).click();
    await page.getByRole('option', { name: /^Sweden/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.poll(titles).toEqual(['Software Engineer 1']);
    await expect.element(page.getByText(/^No jobs/)).not.toBeInTheDocument();
  });

  it('says they’re on their way where there’s no job to list yet', async () => {
    await kept(2000, { SE: [job('1')] }, []);
    await settings.set('boardPlaces', ['SE']);
    let arrive: (() => void) | undefined;
    came = async () => {
      await new Promise<void>((resolve) => {
        arrive = resolve;
      });
      await kept(2000, { SE: [job('1')] });
      return true;
    };
    show();
    await expect.poll(rowsHeld).toBe(3);
    await expect.element(page.getByText('In Sweden.', { exact: true })).toBeVisible();
    await expect.poll(() => arrive).toBeDefined();
    arrive?.();
    await expect.poll(titles).toEqual(['Software Engineer 1']);
  });

  it('says where the feed has some too, and names no country where none was chosen', async () => {
    await settings.set('boardPlaces', ['SE']);
    await kept(2000, { SE: [job('1')] });
    await fromFeed(NOW - 2 * HOUR);
    show();
    await expect
      .element(
        page.getByText(
          /^Of the 1 job with a posting to read, in Sweden, and from your feed, scored out of 100/,
        ),
      )
      .toBeVisible();
    await settings.set('boardPlaces', []);
    await expect.element(page.getByText(/^From 1 board\./)).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Sweden', exact: true }))
      .not.toBeInTheDocument();
  });
});
