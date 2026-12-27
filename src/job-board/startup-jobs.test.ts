import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Markup, PostingPart } from '../boards/description';
import { apiPage, feedOf, inApi, inFeed } from '../boards/startup-jobs.fixture';
import { setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import {
  STARTUP_JOBS,
  STARTUP_JOBS_CHANGED,
  startupJobsChangedAt,
  startupJobsReader,
} from './startup-jobs';

/* Startup Jobs' jobs kept in the browser, from a stand-in for its API and its feed. */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const START = Date.parse('2026-12-27T09:00:00Z');
const FEED = 'https://startup.jobs/feeds/jobs?role=engineering';

let db: AppDb;
let logged: string[];
let clock: number;
beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  clock = START;
  logged = [];
  setLogSink((_, message, details) => logged.push([message, ...details].join(' ')));
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

/** A software job there in Sweden, by its number, unless it's said to be something else. */
const one = (id: number, said: Record<string, unknown> = {}) =>
  inApi({
    id,
    title: `Software Engineer ${String(id)}`,
    url: `https://startup.jobs/software-engineer-${String(id)}?utm_source=mine&utm_medium=api`,
    description_html: '<p>Requirements</p>',
    ...said,
  });
const inGermany = {
  location: { city: 'Föhrhafen', state: null, country: 'Germany', country_code: 'DE' },
};

/** What a posting's words are read into here. */
const PARTS: PostingPart[] = [
  { headings: ['Requirements'], lines: ['5 years with tidal models', 'We sponsor visas'] },
];

/** Its site: an answer a page, by the country and the page asked for, and what was asked of it. */
function startupJobs(theirKey?: string) {
  const pages = new Map<string, unknown>();
  const asked: string[] = [];
  const sent: (RequestInit | undefined)[] = [];
  const waited: number[] = [];
  const read: (readonly Markup[])[] = [];
  /** What happens as each page is asked for. */
  const on = new Map<string, () => Promise<void>>();
  const site = {
    on,
    pages,
    asked,
    sent,
    waited,
    read,
    key: theirKey,
    chosen: ['SE'] as string[] | null,
    /** Puts up a country's pages, each with where the next is. */
    put: (country: string, ...each: unknown[][]) => {
      for (const [index, jobs] of each.entries()) {
        const next = index + 1 < each.length ? index + 1 : null;
        pages.set(index === 0 ? country : `${country} after ${String(index)}`, apiPage(jobs, next));
      }
    },
  };
  /** Each time it said what's kept had changed. */
  const told: number[] = [];
  const note = (row: unknown) => {
    const { name, changedAt = 0 } = row as { name: string; changedAt?: number };
    if (name === STARTUP_JOBS_CHANGED) told.push(changedAt);
  };
  db.board.hook('creating', (_, row) => {
    note(row);
  });
  db.board.hook('updating', (changes, _, row) => {
    note({ name: row.name, ...changes });
  });
  const run = startupJobsReader({
    db,
    chosen: () => Promise.resolve(site.chosen),
    key: () => Promise.resolve(site.key),
    parts: (pieces) => {
      read.push(pieces);
      return Promise.resolve(PARTS);
    },
    now: () => clock,
    wait: (time) => {
      waited.push(time);
      clock += time;
      return Promise.resolve();
    },
    send: (async (input: string, init?: RequestInit) => {
      const { searchParams } = new URL(input);
      const name =
        input === FEED
          ? 'feed'
          : [searchParams.get('country') ?? 'all', searchParams.get('starting_after')]
              .filter(Boolean)
              .join(' after ');
      asked.push(name);
      sent.push(init);
      await on.get(name)?.();
      const answer = pages.get(name) ?? 404;
      if (typeof answer === 'number') return new Response('', { status: answer });
      if (typeof answer !== 'string') return Response.json(answer);
      const headers = { 'content-type': 'application/rss+xml; charset=utf-8' };
      return new Response(answer, { headers });
    }) as typeof fetch,
  });
  /** One reading, a while after the last: gives what it asked for. */
  const readAfter = async (time = 0): Promise<string[]> => {
    clock += time;
    asked.length = 0;
    await run();
    return [...asked];
  };
  return { ...site, site, readAfter, told: () => told };
}

const ids = async () => (await db.startupJobs.toArray()).map(({ id }) => id).sort();
const found = async () =>
  Object.fromEntries((await db.startupJobs.toArray()).map(({ id, job }) => [id, job.foundAt]));
const standing = async () => {
  const kept = await db.board.get(STARTUP_JOBS);
  return kept !== undefined && 'read' in kept ? kept : undefined;
};

describe('Startup Jobs with a key', () => {
  it('keeps every software job in the countries chosen, with what its posting asks', async () => {
    const { put, readAfter, sent, read } = startupJobs('sj_harbour');
    put('SE', [one(1), one(2, { title: 'Dock Scheduler' })], [one(3)]);
    expect(await readAfter()).toEqual(['SE', 'SE after 1']);
    expect(await ids()).toEqual(['1', '3']);
    const [first] = await db.startupJobs.toArray();
    expect(first).toMatchObject({
      employer: { name: 'kelpline-ports', company: 'Kelpline Ports' },
      job: {
        job: 'software-engineer-1?utm_source=mine&utm_medium=api',
        title: 'Software Engineer 1',
        places: ['Ystad, Sweden'],
        countries: ['SE'],
        regions: [],
        remote: false,
        workplace: 'onsite',
        postedAt: Date.parse('2026-12-26T10:21:30Z'),
        visa: 'yes',
        asks: { years: 5 },
      },
    });
    // Of a job that isn't software nothing is read.
    expect(read).toEqual([
      [{ markup: '<p>Requirements</p>' }],
      [{ markup: '<p>Requirements</p>' }],
    ]);
    for (const init of sent) {
      expect(init).toMatchObject({
        credentials: 'omit',
        headers: { authorization: 'Bearer sj_harbour' },
      });
    }
  });

  it('asks at the pace it takes, over all of its pages and countries', async () => {
    const { put, readAfter, waited, site } = startupJobs('sj_harbour');
    site.chosen = ['SE', 'unsaid', 'DE'];
    put('SE', [one(1)], [one(2)]);
    put('DE', [one(3, inGermany)]);
    expect(await readAfter()).toEqual(['SE', 'SE after 1', 'DE']);
    expect(waited).toEqual([4000, 4000]);
    expect(await ids()).toEqual(['1', '2', '3']);
  });

  it('asks for every country’s at once where they’d work anywhere', async () => {
    const { put, readAfter, site } = startupJobs('sj_harbour');
    site.chosen = ['everywhere', 'but:DE'];
    put('all', [one(1), one(2, { location: null, workplace_type: 'remote' })]);
    expect(await readAfter()).toEqual(['all']);
    await readAfter(HOUR);
    expect(await ids()).toEqual(['1', '2']);
    expect((await db.startupJobs.get('2'))?.job).toMatchObject({ places: [], remote: true });
  });

  it('reads only what’s new until a day has passed, and that every two hours', async () => {
    const { put, readAfter } = startupJobs('sj_harbour');
    put('SE', [one(1)], [one(2)], [one(3)]);
    await readAfter();
    expect(await readAfter(HOUR)).toEqual([]);
    // Nothing new, so it stops at the first page.
    expect(await readAfter(HOUR)).toEqual(['SE']);
    expect(await readAfter(HOUR)).toEqual([]);
    // One new at the front: on to a page of ones that are here.
    put('SE', [one(4), one(1)], [one(2)], [one(3)]);
    expect(await readAfter(HOUR)).toEqual(['SE', 'SE after 1']);
    // A page with no software in it says nothing of whether there's more.
    put('SE', [one(9, { title: 'Cook' })], [one(5)], [one(1)], [one(3)]);
    expect(await readAfter(2 * HOUR)).toEqual(['SE', 'SE after 1', 'SE after 2']);
    expect(await ids()).toEqual(['1', '2', '3', '4', '5']);
    // Then all of it again, once a day, however lately what's new was read.
    expect(await readAfter(DAY - 7 * HOUR)).toHaveLength(2);
    expect(await readAfter(1.5 * HOUR)).toHaveLength(4);
  });

  it('says when a job came, but of the ones a first reading finds', async () => {
    const { put, readAfter } = startupJobs('sj_harbour');
    put('SE', [one(1)], [one(2)]);
    await readAfter();
    expect(await found()).toStrictEqual({ 1: undefined, 2: undefined });
    put('SE', [one(3), one(1)], [one(2)]);
    await readAfter(2 * HOUR);
    const { 3: came } = await found();
    expect(came).toBeGreaterThan(START + 2 * HOUR - 1);
    // It's as new as it was when all of them are read again, and one that's found then is news.
    put('SE', [one(3), one(1)], [one(2), one(4)]);
    await readAfter(DAY);
    const { 4: later, ...rest } = await found();
    expect(rest).toStrictEqual({ 1: undefined, 2: undefined, 3: came });
    expect(later).toBeGreaterThan(came ?? Infinity);
  });

  it('lets go of the ones that closed, once all of its country has been read', async () => {
    const { put, pages, readAfter, site } = startupJobs('sj_harbour');
    site.chosen = ['SE', 'DE'];
    put('SE', [one(1), one(2)]);
    put('DE', [one(3, inGermany)]);
    await readAfter();
    put('SE', [one(2)]);
    await readAfter(2 * HOUR);
    expect(await ids()).toEqual(['1', '2', '3']);
    // Nothing's known of Germany's this time.
    pages.set('DE', 503);
    await readAfter(DAY);
    expect(await ids()).toEqual(['2', '3']);
  });

  it('goes on from where it was cut short', async () => {
    const { put, pages, readAfter } = startupJobs('sj_harbour');
    put('SE', [one(1)], [one(2)], [one(3)]);
    pages.set('SE after 2', 503);
    expect(await readAfter()).toEqual(['SE', 'SE after 1', 'SE after 2']);
    expect(logged).toEqual(['Startup Jobs: a page couldn’t be read SE HTTP 503']);
    put('SE', [one(1)], [one(2)], [one(3)]);
    expect(await readAfter(20 * 60_000)).toEqual(['SE after 2']);
    // The ones read before it was cut short aren't taken for closed, nor any of them for news.
    expect(await found()).toStrictEqual({ 1: undefined, 2: undefined, 3: undefined });
    expect(await readAfter(HOUR)).toEqual([]);
  });

  it('keeps what it had read, however often it’s cut short', async () => {
    const { put, pages, readAfter } = startupJobs('sj_harbour');
    for (const cut of ['SE after 1', 'SE after 2', 'none']) {
      put('SE', [one(1)], [one(2)], [one(3)]);
      pages.set(cut, 503);
      await readAfter(20 * 60_000);
    }
    expect(await ids()).toEqual(['1', '2', '3']);
  });

  it('reads the rest where a look for what’s new was cut short', async () => {
    const { put, pages, readAfter } = startupJobs('sj_harbour');
    put('SE', [one(1)], [one(2)]);
    await readAfter();
    put('SE', [one(4)], [one(3)], [one(1)]);
    pages.set('SE after 1', 503);
    await readAfter(2 * HOUR);
    expect(await ids()).toEqual(['1', '2', '4']);
    // Its first page is here by now, so begun again it would stop there.
    put('SE', [one(4)], [one(3)], [one(1)]);
    expect(await readAfter(20 * 60_000)).toEqual(['SE after 1', 'SE after 2']);
    // That's all of it, so the one that wasn't there has closed.
    expect(await ids()).toEqual(['1', '3', '4']);
    expect((await found())['3']).toBe(clock - 4000);
  });

  it('begins again where that was a day ago, or its place there is lost', async () => {
    const { put, pages, readAfter } = startupJobs('sj_harbour');
    put('SE', [one(1)], [one(2)]);
    pages.set('SE after 1', 429);
    await readAfter();
    expect(await readAfter(DAY + 1)).toEqual(['SE', 'SE after 1']);
    pages.set('SE after 1', 400);
    expect(await readAfter(HOUR)).toEqual(['SE after 1']);
    expect(await readAfter(HOUR)).toEqual(['SE', 'SE after 1']);
  });

  it('reads all of it again where a look for what’s new lost its place', async () => {
    for (const answer of [400, 401]) {
      await db.startupJobs.clear();
      await db.board.clear();
      const { put, pages, readAfter } = startupJobs('sj_harbour');
      put('SE', [one(1)], [one(2)]);
      await readAfter();
      put('SE', [one(4)], [one(3)], [one(1)]);
      pages.set('SE after 1', answer);
      await readAfter(2 * HOUR);
      put('SE', [one(4)], [one(3)], [one(1)]);
      expect(await readAfter(HOUR)).toEqual(['SE', 'SE after 1', 'SE after 2']);
      expect(await ids()).toEqual(['1', '3', '4']);
    }
  });

  it('stops as they delete it all, restore a backup, take the key off or choose elsewhere', async () => {
    const { put, readAfter, site, on } = startupJobs('sj_harbour');
    const wipe = async () => {
      await db.startupJobs.clear();
      await db.board.clear();
    };
    const cutBy = async (change: () => unknown) => {
      Object.assign(site, { key: 'sj_harbour', chosen: ['SE'] });
      await wipe();
      put('SE', [one(1)], [one(2)], [one(3)]);
      on.set('SE after 1', async () => {
        await change();
      });
      expect(await readAfter(HOUR)).toEqual(['SE', 'SE after 1']);
      return ids();
    };
    expect(await cutBy(() => (site.key = undefined))).toEqual(['1']);
    expect(await cutBy(() => (site.chosen = ['DE']))).toEqual(['1']);
    const deleteAll = () => {
      site.chosen = null;
      return wipe();
    };
    expect(await cutBy(deleteAll)).toEqual([]);
    expect(await cutBy(wipe)).toEqual([]);
    expect(await standing()).toBeUndefined();
    // Begun again after a restore, all of it's read, and none is news.
    on.clear();
    await readAfter(HOUR);
    expect(await found()).toStrictEqual({ 1: undefined, 2: undefined, 3: undefined });
  });

  it('stops at an answer it can’t read, and leaves the other countries for the next time', async () => {
    const { pages, readAfter, site } = startupJobs('sj_harbour');
    site.chosen = ['SE', 'DE'];
    pages.set('SE', { error: 'busy' });
    expect(await readAfter()).toEqual(['SE']);
    expect(logged).toEqual(['Startup Jobs: a page couldn’t be read SE in another shape']);
    expect((await standing())?.refused ?? false).toBe(false);
  });

  it('says where the key is refused, and reads the feed until it’s taken', async () => {
    const { put, pages, readAfter, site } = startupJobs('sj_old');
    site.chosen = ['SE', 'DE'];
    pages.set('SE', 401);
    pages.set('feed', feedOf(inFeed({ title: 'Software Engineer at Kelpline Ports' })));
    expect(await readAfter()).toEqual(['SE', 'feed']);
    expect((await standing())?.refused).toBe(true);
    expect(await ids()).toEqual(['7012345']);
    put('SE', [one(1)]);
    put('DE', [one(3, inGermany)]);
    expect(await readAfter(HOUR)).toEqual(['SE', 'DE']);
    expect((await standing())?.refused).toBe(false);
    // Closed since, as all of Sweden's was read without it.
    expect(await ids()).toEqual(['1', '3']);
  });
});

describe('when what’s kept of Startup Jobs changed, for whoever’s looking', () => {
  it('is as a new one came, or one may have closed, and not at a look that found nothing', async () => {
    const { put, pages, readAfter } = startupJobs('sj_harbour');
    const changedAt = () => startupJobsChangedAt(db);
    put('SE', [one(1)]);
    await readAfter();
    const first = await changedAt();
    expect(first).toBe(clock);
    await readAfter(2 * HOUR);
    expect(await changedAt()).toBe(first);
    put('SE', [one(2), one(1)]);
    await readAfter(2 * HOUR);
    expect(await changedAt()).toBe(clock);
    await readAfter(DAY);
    expect(await changedAt()).toBe(clock);
    // A week on, with none of them read since.
    pages.clear();
    await readAfter(8 * DAY);
    expect(await ids()).toEqual([]);
    expect(await changedAt()).toBe(clock);
  });

  it('is every minute or so through a long reading', async () => {
    const { put, readAfter, told } = startupJobs('sj_harbour');
    put('SE', ...Array.from({ length: 40 }, (_, at) => [one(at + 1)]));
    await readAfter();
    // Forty pages, four seconds apart: 156 seconds.
    expect(told()).toEqual([START + 60_000, START + 120_000, START + 156_000]);
  });

  it('is as the feed brings one', async () => {
    const { pages, readAfter } = startupJobs();
    pages.set('feed', feedOf(inFeed({ title: 'Software Engineer at Kelpline Ports' })));
    await readAfter();
    expect(await startupJobsChangedAt(db)).toBe(START);
    await readAfter(HOUR);
    expect(await startupJobsChangedAt(db)).toBe(START);
  });
});

describe('Startup Jobs without a key', () => {
  const job = (id: number, end = 'Ystad, Sweden', title = 'Software Engineer at Kelpline Ports') =>
    inFeed({
      title,
      end,
      link: `https://startup.jobs/software-engineer-${String(id)}?utm_source=rss`,
    });

  it('keeps its newest software jobs in the countries chosen, as they come', async () => {
    const { pages, readAfter, sent } = startupJobs();
    pages.set('feed', feedOf(job(1), job(2, 'Germany'), job(3, 'Sweden', 'Cook at Kelpline')));
    expect(await readAfter()).toEqual(['feed']);
    expect(sent[0]).not.toHaveProperty('headers');
    expect(await found()).toStrictEqual({ 1: undefined });
    expect((await db.startupJobs.get('1'))?.job).toEqual({
      job: 'software-engineer-1?utm_source=rss',
      title: 'Software Engineer',
      places: ['Ystad, Sweden'],
      countries: ['SE'],
      regions: [],
      remote: false,
      postedAt: Date.parse('2026-12-25T22:03:08Z'),
    });
    pages.set('feed', feedOf(job(4, 'Remote, Sweden')));
    await readAfter(HOUR);
    expect(await found()).toStrictEqual({ 1: undefined, 4: START + HOUR });
  });

  it('keeps none where they chose elsewhere, or deleted it all, as it was asked for', async () => {
    const { pages, readAfter, site, on } = startupJobs();
    pages.set('feed', feedOf(job(1)));
    for (const chosen of [null, ['DE']]) {
      site.chosen = ['SE'];
      on.set('feed', () => {
        site.chosen = chosen;
        return Promise.resolve();
      });
      await readAfter(HOUR);
      expect(await ids()).toEqual([]);
      expect(await standing()).toBeUndefined();
    }
  });

  it('takes none for news in a country chosen since, or chosen again', async () => {
    const { pages, readAfter, site } = startupJobs();
    pages.set('feed', feedOf(job(1), job(2, 'Kiel, Germany')));
    await readAfter();
    site.chosen = ['SE', 'DE'];
    await readAfter(HOUR);
    expect(await found()).toStrictEqual({ 1: undefined, 2: undefined });
    pages.set('feed', feedOf(job(1), job(2, 'Kiel, Germany'), job(3, 'Kiel, Germany')));
    await readAfter(HOUR);
    expect(await found()).toStrictEqual({ 1: undefined, 2: undefined, 3: START + 2 * HOUR });
    site.chosen = [];
    await readAfter(HOUR);
    site.chosen = ['SE'];
    await readAfter(HOUR);
    expect(await found()).toStrictEqual({ 1: undefined });
  });

  it('keeps what its API said of a job, and that it’s still there', async () => {
    const { put, pages, readAfter, site } = startupJobs('sj_harbour');
    put('SE', [one(1), one(2)]);
    await readAfter();
    site.key = undefined;
    pages.set('feed', feedOf(job(1)));
    await readAfter(6 * DAY);
    await readAfter(2 * DAY);
    expect(await ids()).toEqual(['1']);
    expect((await db.startupJobs.get('1'))?.job.asks?.years).toBe(5);
  });

  it('says in the log why its feed couldn’t be read', async () => {
    const { pages, readAfter } = startupJobs();
    pages.set('feed', 503);
    await readAfter();
    pages.set('feed', '<html>Busy</html>');
    await readAfter(HOUR);
    expect(logged).toEqual([
      'Startup Jobs: its feed couldn’t be read HTTP 503',
      'Startup Jobs: its feed couldn’t be read in another shape',
    ]);
  });
});

describe('What’s kept of Startup Jobs', () => {
  it('goes within seven days of when it was last read, as its terms ask', async () => {
    const { put, readAfter, pages } = startupJobs('sj_harbour');
    put('SE', [one(1)]);
    await readAfter();
    pages.set('SE', 503);
    await readAfter(7 * DAY);
    expect(await ids()).toEqual(['1']);
    await readAfter(1);
    expect(await ids()).toEqual([]);
  });

  it('goes with its country, which is read as for the first time if it’s chosen again', async () => {
    const { put, readAfter, site } = startupJobs('sj_harbour');
    site.chosen = ['SE', 'DE'];
    put('SE', [one(1)]);
    put('DE', [one(3, inGermany)]);
    await readAfter();
    site.chosen = ['DE'];
    await readAfter(HOUR);
    expect(await ids()).toEqual(['3']);
    site.chosen = ['SE', 'DE'];
    expect(await readAfter()).toEqual(['SE']);
    expect(await found()).toStrictEqual({ 1: undefined, 3: undefined });
  });

  it('is nothing where no country was chosen, and nothing’s asked for', async () => {
    const { put, readAfter, site } = startupJobs('sj_harbour');
    put('SE', [one(1)]);
    await readAfter();
    for (const none of [[], ['unsaid'], null]) {
      for (const key of ['sj_harbour', undefined]) {
        Object.assign(site, { chosen: none, key });
        expect(await readAfter(DAY)).toEqual([]);
        expect(await ids()).toEqual([]);
      }
    }
  });
});
