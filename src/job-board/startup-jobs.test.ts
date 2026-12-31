import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Markup, PostingPart } from '../boards/description';
import { apiPage, feedOf, inApi, inFeed } from '../boards/startup-jobs.fixture';
import { setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import {
  STARTUP_JOBS,
  startupJobsChangedAt,
  startupJobsReader,
  startupJobsRefused,
} from './startup-jobs';

/* Startup Jobs' jobs kept in the browser, from a stand-in for its API and its feed. */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const START = Date.parse('2026-12-27T09:00:00Z');
const FEED = 'https://startup.jobs/feeds/jobs';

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

/** A job there in Sweden, by its number, unless it's said to be something else. */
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
    chosen: ['SE'] as string[],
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
  const note = (row: object) => {
    if ('changedAt' in row) told.push(row.changedAt as number);
  };
  db.board.hook('creating', (_, row) => {
    note(row);
  });
  db.board.hook('updating', (changes) => {
    note(changes);
  });
  const run = startupJobsReader({
    db,
    places: () => Promise.resolve(site.chosen),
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
  return { ...site, site, readAfter, told };
}

const ids = async () => (await db.startupJobs.toArray()).map(({ id }) => id).sort();
const found = async () =>
  Object.fromEntries((await db.startupJobs.toArray()).map(({ id, job }) => [id, job.foundAt]));
const standing = async () => {
  const kept = await db.board.get(STARTUP_JOBS);
  return kept !== undefined && 'read' in kept ? kept : undefined;
};

describe('Startup Jobs with a key', () => {
  it('keeps every job in the countries chosen, whatever it is, with what its posting asks', async () => {
    const { put, readAfter, sent, read } = startupJobs('sj_harbour');
    put('SE', [one(1), one(2, { title: 'Cook' })], [one(3)]);
    expect(await readAfter()).toEqual(['SE', 'SE after 1']);
    expect(await ids()).toEqual(['1', '2', '3']);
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
    expect(read).toEqual([1, 2, 3].map(() => [{ markup: '<p>Requirements</p>' }]));
    for (const init of sent) {
      expect(init).toMatchObject({
        credentials: 'omit',
        headers: { authorization: 'Bearer sj_harbour' },
      });
    }
  });

  it('keeps none whose title says there’s no job', async () => {
    const { put, readAfter } = startupJobs('sj_harbour');
    put('SE', [one(1), one(2, { title: 'Open Application' })]);
    await readAfter();
    expect(await ids()).toEqual(['1']);
    // One an older copy kept goes as a closed one does.
    const [kept] = await db.startupJobs.toArray();
    if (kept !== undefined) await db.startupJobs.put({ ...kept, id: '2' });
    await readAfter(8 * HOUR);
    expect(await ids()).toEqual(['1']);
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

  it('reads all of a country every eight hours', async () => {
    const { put, readAfter } = startupJobs('sj_harbour');
    put('SE', [one(1)], [one(2)]);
    await readAfter();
    expect(await readAfter(8 * HOUR - 4000 - 1)).toEqual([]);
    // Whatever's here already: a new one can come in anywhere among them.
    put('SE', [one(1)], [one(2)], [one(3)]);
    expect(await readAfter(1)).toEqual(['SE', 'SE after 1', 'SE after 2']);
    expect(await ids()).toEqual(['1', '2', '3']);
    expect(await readAfter(7 * HOUR)).toEqual([]);
  });

  it('reads one with more than 2,000 once a day, as it takes minutes', async () => {
    const { put, pages, readAfter } = startupJobs('sj_harbour');
    // The same few on its many pages, as it's how many it lists that counts.
    const some = Array.from({ length: 50 }, (_, id) => one(id));
    const full = Array.from({ length: 41 }, () => some);
    put('SE', ...full);
    // Cut short, it goes on counting from there.
    pages.set('SE after 30', 503);
    await readAfter();
    put('SE', ...full);
    expect(await readAfter(20 * 60_000)).toHaveLength(11);
    expect(await readAfter(20 * HOUR)).toEqual([]);
    put('SE', ...full.slice(1));
    expect(await readAfter(4 * HOUR)).toHaveLength(40);
    // One that hasn't as many now is read as often as any.
    expect(await readAfter(8 * HOUR)).toHaveLength(40);
  });

  it('reads all of a country again that it only had the jobs in engineering of', async () => {
    const { put, readAfter } = startupJobs('sj_harbour');
    const before = { name: STARTUP_JOBS, read: { SE: { wholeAt: START - HOUR } }, refused: false };
    await db.board.put({ ...before, name: STARTUP_JOBS });
    put('SE', [one(1), one(2, { title: 'Cook' })]);
    expect(await readAfter()).toEqual(['SE']);
    // The others were there all along, so they're no news.
    expect(await found()).toStrictEqual({ 1: undefined, 2: undefined });
    expect(Object.keys((await standing())?.read ?? {})).toEqual(['all:SE']);
  });

  it('says when a job came, but of the ones a first reading finds', async () => {
    const { put, readAfter } = startupJobs('sj_harbour');
    put('SE', [one(1)], [one(2)]);
    await readAfter();
    expect(await found()).toStrictEqual({ 1: undefined, 2: undefined });
    put('SE', [one(3), one(1)], [one(2)]);
    await readAfter(8 * HOUR);
    const { 3: came } = await found();
    expect(came).toBe(clock - 4000);
    // It's as new as it was when they're read again.
    put('SE', [one(3), one(1)], [one(2), one(4)]);
    await readAfter(8 * HOUR);
    expect(await found()).toStrictEqual({ 1: undefined, 2: undefined, 3: came, 4: clock });
  });

  it('takes none for news where what it read before has gone, after a week without a key', async () => {
    const there = startupJobs('sj_harbour');
    there.put('SE', [one(1), one(2)]);
    await there.readAfter();
    there.site.key = undefined;
    await there.readAfter(8 * DAY);
    expect(await ids()).toEqual([]);

    // Two of them were there before, and nothing here can tell which.
    there.site.key = 'sj_harbour';
    there.put('SE', [one(1), one(2), one(3)]);
    await there.readAfter(HOUR);
    expect(await found()).toEqual({ 1: undefined, 2: undefined, 3: undefined });
    // From then on it's as ever.
    there.put('SE', [one(1), one(2), one(3), one(4)]);
    await there.readAfter(8 * HOUR);
    expect(await found()).toMatchObject({ 3: undefined, 4: clock });
  });

  it('lets go of the ones that closed, once all of its country has been read', async () => {
    const { put, pages, readAfter, site } = startupJobs('sj_harbour');
    site.chosen = ['SE', 'DE'];
    put('SE', [one(1), one(2)], [one(4)]);
    put('DE', [one(3, inGermany)]);
    await readAfter();
    put('SE', [one(2)], []);
    pages.set('SE after 1', 503);
    pages.set('DE', 503);
    await readAfter(DAY);
    expect(await ids()).toEqual(['1', '2', '3', '4']);
    put('SE', [one(2)], []);
    await readAfter(HOUR);
    // Nothing's known of Germany's still.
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
    // Eight hours from when it began, as that's how old its first page is.
    expect(await readAfter(7 * HOUR)).toEqual([]);
    put('SE', [one(1)], [one(2)], [one(4)]);
    pages.set('SE after 2', 503);
    expect(await readAfter(40 * 60_000)).toHaveLength(3);
    put('SE', [one(1)], [one(2)], [one(4)]);
    // One that's new since the first reading is news, though this one was cut short.
    expect(await readAfter(20 * 60_000)).toEqual(['SE after 2']);
    expect(await found()).toStrictEqual({ 1: undefined, 2: undefined, 4: clock });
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

  it('begins again where it was left for a day', async () => {
    const { put, pages, readAfter } = startupJobs('sj_harbour');
    put('SE', [one(1)], [one(2)]);
    pages.set('SE after 1', 503);
    await readAfter();
    expect(await readAfter(DAY - 4000 - 1)).toEqual(['SE after 1']);
    expect(await readAfter(4000 + 1)).toEqual(['SE', 'SE after 1']);
  });

  it('misses none where its place there is lost, however often', async () => {
    for (const answer of [400, 401]) {
      await db.startupJobs.clear();
      await db.board.clear();
      const { put, pages, readAfter } = startupJobs('sj_harbour');
      // The feed's read where the key's refused, and none of it says how far its API was read.
      pages.set('feed', feedOf(inFeed({ end: 'Kiel, Germany' })));
      put('SE', [one(1)], [one(2)]);
      await readAfter();
      put('SE', [one(4)], [one(3)], [one(1)]);
      pages.set('SE after 1', answer);
      await readAfter(8 * HOUR);
      expect(await ids()).toEqual(['1', '2', '4']);
      pages.set('SE', answer);
      const [first] = await readAfter(20 * 60_000);
      expect(first).toBe('SE');
      put('SE', [one(4)], [one(3)], [one(1)]);
      expect(await readAfter(20 * 60_000)).toEqual(['SE', 'SE after 1', 'SE after 2']);
      expect(await ids()).toEqual(['1', '3', '4']);
      expect((await found())['3']).toBe(clock - 4000);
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
      site.chosen = [];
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

  it('keeps nothing of an answer that comes after any of that, whatever it says', async () => {
    const { put, readAfter, site, on, pages } = startupJobs('sj_harbour');
    for (const answer of [400, 401, apiPage([one(3)], null)]) {
      put('SE', [one(1)]);
      await readAfter(HOUR);
      pages.set('SE', answer);
      // What was read is deleted meanwhile, their key and what they chose left as they are.
      on.set('SE', async () => {
        await db.startupJobs.clear();
        await db.board.clear();
      });
      expect(await readAfter(8 * HOUR)).toEqual(['SE']);
      expect(await ids()).toEqual([]);
      expect(await standing()).toBeUndefined();
      // Another key put in the place of this one isn't the one that was refused.
      on.set('SE', () => {
        site.key = 'sj_another';
        return Promise.resolve();
      });
      const [first] = await readAfter(HOUR);
      expect(first).toBe('SE');
      expect(await standing()).toMatchObject({ refused: false });
      Object.assign(site, { key: 'sj_harbour' });
      on.clear();
    }
  });

  it('goes on to the next country where one can’t be read', async () => {
    const { put, pages, readAfter, site, on } = startupJobs('sj_harbour');
    site.chosen = ['SE', 'DE'];
    put('DE', [one(3, inGermany)]);
    for (const [answer, why] of [
      [404, 'HTTP 404'],
      [400, 'HTTP 400'],
      [503, 'HTTP 503'],
      [{ error: 'busy' }, 'in another shape'],
      ['none', 'no answer'],
    ] as const) {
      logged = [];
      pages.set('SE', answer);
      if (answer === 'none') on.set('SE', () => Promise.reject(new TypeError('Failed to fetch')));
      expect(await readAfter(8 * HOUR)).toEqual(['SE', 'DE']);
      expect(logged).toEqual([`Startup Jobs: a page couldn’t be read SE ${why}`]);
      expect((await db.startupJobs.get('3'))?.readAt).toBe(clock);
      expect(await startupJobsRefused(db)).toBe(false);
    }
  });

  it('stops where it’s asked too often, as that’s for every country', async () => {
    const { put, pages, readAfter, site } = startupJobs('sj_harbour');
    site.chosen = ['SE', 'DE'];
    put('DE', [one(3, inGermany)]);
    pages.set('SE', 429);
    expect(await readAfter()).toEqual(['SE']);
  });

  it('says where the key is refused, and reads the feed until it’s taken', async () => {
    const { put, pages, readAfter, site } = startupJobs('sj_old');
    site.chosen = ['SE', 'DE'];
    pages.set('SE', 401);
    pages.set('feed', feedOf(inFeed({ title: 'Software Engineer at Kelpline Ports' })));
    expect(await readAfter()).toEqual(['SE', 'feed']);
    expect(await startupJobsRefused(db)).toBe(true);
    expect(await ids()).toEqual(['7012345']);
    pages.set('SE', 503);
    pages.set('DE', 503);
    expect(await readAfter(HOUR)).toEqual(['SE', 'DE']);
    // Nothing's come yet to say it's taken.
    expect(await startupJobsRefused(db)).toBe(true);
    put('SE', [one(1)]);
    put('DE', [one(3, inGermany)]);
    expect(await readAfter(HOUR)).toEqual(['SE', 'DE']);
    expect(await startupJobsRefused(db)).toBe(false);
    // Closed since, as all of Sweden's was read without it.
    expect(await ids()).toEqual(['1', '3']);
  });
});

describe('when what’s kept of Startup Jobs changed, for whoever’s looking', () => {
  it('is as one came or closed, and not after a reading that found the same', async () => {
    const { put, pages, readAfter, told } = startupJobs('sj_harbour');
    put('SE', [one(1)]);
    await readAfter();
    expect(told).toEqual([START]);
    await readAfter(8 * HOUR);
    expect(told).toHaveLength(1);
    put('SE', [one(2), one(1)]);
    await readAfter(8 * HOUR);
    expect(told.slice(1)).toEqual([clock]);
    put('SE', [one(2)]);
    await readAfter(8 * HOUR);
    expect(told.slice(2)).toEqual([clock]);
    // A week on, with none of them read since.
    pages.clear();
    await readAfter(8 * DAY);
    expect(await ids()).toEqual([]);
    expect(told.slice(3)).toEqual([clock]);
    expect(await startupJobsChangedAt(db)).toBe(clock);
  });

  it('is every minute or so through a long reading, and as one’s cut short', async () => {
    const { put, pages, readAfter, told } = startupJobs('sj_harbour');
    put('SE', ...Array.from({ length: 41 }, (_, at) => [one(at + 1)]));
    pages.set('SE after 40', 503);
    await readAfter();
    // Forty pages, four seconds apart: the last at 156 seconds, and the one that failed at 160.
    expect(told).toEqual([START + 60_000, START + 120_000, START + 160_000]);
    // Once for one that's new, however long the rest of them take.
    pages.set('SE after 40', apiPage([one(41), one(42)]));
    await readAfter();
    expect(told.slice(3)).toEqual([clock]);
    pages.set('SE', apiPage([one(43), one(1)], 1));
    const began = clock + 8 * HOUR;
    await readAfter(8 * HOUR);
    expect(told.slice(4)).toEqual([began + 60_000]);
  });

  it('is as the feed brings one', async () => {
    const { pages, readAfter, told } = startupJobs();
    pages.set('feed', feedOf(inFeed({ title: 'Software Engineer at Kelpline Ports' })));
    await readAfter();
    await readAfter(HOUR);
    expect(told).toEqual([START]);
  });

  it('is nothing once they’ve deleted it all, or have no country chosen', async () => {
    const { put, readAfter, site, on } = startupJobs('sj_harbour');
    put('SE', [one(1)], [one(2)]);
    on.set('SE after 1', async () => {
      await db.startupJobs.clear();
      await db.board.clear();
    });
    await readAfter();
    expect(await startupJobsChangedAt(db)).toBe(0);
    on.clear();
    await readAfter(HOUR);
    expect(await startupJobsChangedAt(db)).toBe(clock);
    site.chosen = [];
    await readAfter(HOUR);
    expect(await startupJobsChangedAt(db)).toBe(0);
  });
});

describe('Startup Jobs without a key', () => {
  const job = (id: number, end = 'Ystad, Sweden', title = 'Software Engineer at Kelpline Ports') =>
    inFeed({
      title,
      end,
      link: `https://startup.jobs/software-engineer-${String(id)}?utm_source=rss`,
    });

  it('keeps its newest jobs in the countries chosen, as they come', async () => {
    const { pages, readAfter, sent } = startupJobs();
    pages.set('feed', feedOf(job(1), job(2, 'Germany'), job(3, 'Sweden', 'Cook at Kelpline')));
    expect(await readAfter()).toEqual(['feed']);
    expect(sent[0]).not.toHaveProperty('headers');
    expect(await found()).toStrictEqual({ 1: undefined, 3: undefined });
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
    expect(await found()).toStrictEqual({ 1: undefined, 3: undefined, 4: START + HOUR });
  });

  it('keeps none where they chose elsewhere, or deleted it all, as it was asked for', async () => {
    const { pages, readAfter, site, on } = startupJobs();
    pages.set('feed', feedOf(job(1)));
    for (const chosen of [[], ['DE']]) {
      site.chosen = ['SE'];
      on.set('feed', async () => {
        site.chosen = chosen;
        if (chosen.length === 0) await db.board.clear();
      });
      await readAfter(HOUR);
      expect(await ids()).toEqual([]);
      // Nor is it taken for read.
      expect((await standing())?.read).toEqual(chosen.length === 0 ? undefined : {});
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
    for (const none of [[], ['unsaid']]) {
      for (const key of ['sj_harbour', undefined]) {
        Object.assign(site, { chosen: none, key });
        expect(await readAfter(DAY)).toEqual([]);
        expect(await ids()).toEqual([]);
      }
    }
  });
});
