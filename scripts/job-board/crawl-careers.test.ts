import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GIVEN_UP, OUT_OF_TIME, type Answer, type Ask } from './ask';
import type { Seen } from './crawl';
import { findCareers } from './crawl-careers';
import { looksLikeList, type WithJobs } from './crawl-pages';
import { readEntries } from './kept-files';
import { writeTitles } from './known-titles';
import { readLinks } from './page-links';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'crawl-careers-'));
  writeTitles(folder, { titles: new Set(['purser']), roles: new Set(['pilot']) });
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(folder, { recursive: true });
});

const CRAWL = 'CC-MAIN-2027-09';
const FILE = `crawl-data/${CRAWL}/0.warc.gz`;

const link = (to: string, says = 'Read more') => `<a href="${to}">${says}</a>`;
/** A list with a job on it, and one with none. */
const PILOT = link('/careers/night-pilot');
const NONE = link('/careers/our-culture');

/** What each page of the web had when the crawl read it, by its address. */
type Web = Record<string, string>;

/** Has the folder say what a share of a crawl's index has of some sites. */
function write(sites: readonly WithJobs[], share = '1-of-1') {
  mkdirSync(join(folder, 'pages'), { recursive: true });
  writeFileSync(join(folder, 'pages', `${share}.json`), JSON.stringify(sites));
}

/**
 * Some sites as a crawl's index has them: how many pages like a job's each has, and where it has its
 * list. Each page is by itself in the archive, 100 bytes on from the one before.
 */
const sitesOf = (web: Web): WithJobs[] =>
  [...Map.groupBy(Object.keys(web), (address) => new URL(address).host)].map(([host, theirs]) => {
    const at = theirs.map((address) => ({
      ...{ address, file: FILE, from: Object.keys(web).indexOf(address) * 100, length: 90 },
    }));
    const list = at.find(({ address }) => looksLikeList(host, new URL(address).pathname));
    const some = at.filter((page) => page !== list);
    return { host, pages: some.length, some, ...(list && { list }) };
  });

/** Has the folder's index have some pages, and gives what the archive answers for them. */
function crawled(web: Web) {
  write(sitesOf(web));
  const all = Object.entries(web);
  const asked: string[] = [];
  const ask: Ask = (address, what, { bytes: [from, to] = [0, 0] } = {}) => {
    expect([address, what, to - from]).toEqual([
      `https://data.commoncrawl.org/${FILE}`,
      'file',
      89,
    ]);
    const [url = '', page = ''] = all[from / 100] ?? [];
    asked.push(url.replace('https://', ''));
    const record = `WARC/1.0\r\nWARC-Type: response\r\n\r\nHTTP/1.1 200 OK\r\n\r\n${page}`;
    return Promise.resolve({ kind: 'answered', data: record });
  };
  return { ask, asked };
}

const found = (): unknown => JSON.parse(readFileSync(join(folder, `${CRAWL}.json`), 'utf8'));
const left = () => [...readEntries(join(folder, 'waiting')).keys()].toSorted();
const late: Ask = () => Promise.resolve({ kind: 'failed', why: OUT_OF_TIME });
/** The lines of a run: how many it has, how many have pages like a job's, and what of the lists. */
const lines = (sites: number, withPages: [number, number], lists: [number, number], links = 0) => [
  `${CRAWL}: ${String(sites)} careers sites`,
  `  ${withPages.join(' of the ')} sites that waited have pages like a job’s`,
  `  ${lists.join(' of the ')} with only a list were looked at`,
  `  The lists link to ${String(links)} employers with a board, and to 0 on job systems`,
];

describe('the careers sites in a crawl', () => {
  it('are those with a page like a job’s, none of which is opened', async () => {
    const { ask, asked } = crawled({
      'https://brightwater.example/careers/night-pilot': '',
      'https://northwind.example/careers/our-harbour': '',
      'https://northwind.example/careers': NONE,
    });
    expect((await findCareers(folder, CRAWL, ask)).said.split('\n')).toEqual(
      lines(2, [2, 2], [0, 0]),
    );
    // With nothing of how their jobs' pages are written, as none of those was seen.
    expect(found()).toEqual({ 'brightwater.example': [], 'northwind.example': [] });
    expect(asked).toEqual([]);
    expect(existsSync(join(folder, 'pages'))).toBe(false);
    // Nothing's left, so there's nothing to go on with.
    expect(existsSync(join(folder, 'waiting'))).toBe(false);
  });

  it('are those, too, whose list links to a job, by the titles there are', async () => {
    const { ask, asked } = crawled({
      'https://brightwater.example/careers': NONE + link('/pilot'),
      'https://careers.klp.example/': link('/night-pilot'),
      'https://kelpline.example/careers': PILOT + link('/careers/7', 'Purser'),
      // One that finds people for others, and a page that another site's jobs are on.
      'https://pike.example/jobs': `<title>Pike and Harrow | Staffing</title>${link('/jobs/night-pilot')}`,
      'https://quiet.example/jobs': link('https://tidewater.example/jobs/night-pilot'),
    });
    expect((await findCareers(folder, CRAWL, ask)).said.split('\n')).toEqual(
      lines(2, [0, 5], [5, 5]),
    );
    expect(found()).toEqual({ 'careers.klp.example': [], 'kelpline.example': [] });
    expect(asked).toHaveLength(5);
    expect(left()).toEqual([]);
  });

  it('are those with the pages in one file of the index, and the list in another', async () => {
    const web = {
      'https://kelpline.example/careers': NONE,
      'https://kelpline.example/careers/night-pilot': '',
    };
    const { ask, asked } = crawled(web);
    const [{ list, ...pages }] = sitesOf(web) as [WithJobs];
    const only = { host: pages.host, pages: 0, some: [], ...(list && { list }) };
    for (const [first, second] of [
      [only, pages],
      [pages, only],
    ] as const) {
      write([first], '1-of-2');
      write([second], '2-of-2');
      rmSync(join(folder, `${CRAWL}.json`), { force: true });
      await findCareers(folder, CRAWL, ask);
      expect(found()).toEqual({ 'kelpline.example': [] });
    }
    expect(asked).toEqual([]);
  });

  it('are found once, with “www.” and without, and keep what was known of them', async () => {
    const known = { 'klp.example': ['jobs/*'], 'www.kelpline.example': ['careers/*'] };
    writeFileSync(join(folder, `${CRAWL}.json`), JSON.stringify(known));
    const { ask, asked } = crawled({
      'https://www.klp.example/jobs/night-pilot': '',
      'https://kelpline.example/careers': PILOT,
      'https://northwind.example/jobs/night-pilot': '',
      'https://www.northwind.example/careers': PILOT,
    });
    await findCareers(folder, CRAWL, ask);
    expect(asked).toEqual([]);
    expect(found()).toEqual({ ...known, 'northwind.example': [] });
    expect(left()).toEqual([]);
  });

  it('are found once, where both are being opened', async () => {
    const { ask, asked } = crawled({
      'https://klp.example/careers': PILOT,
      'https://www.klp.example/careers': PILOT,
    });
    await findCareers(folder, CRAWL, ask);
    expect(asked).toHaveLength(2);
    expect(Object.keys(found() as object)).toHaveLength(1);
  });

  it('wait for the next run where this one has no time for them, or can’t read them', async () => {
    const web = {
      'https://brightwater.example/careers': PILOT,
      'https://kelpline.example/careers': PILOT,
      'https://northwind.example/careers': PILOT,
      'https://tidewater.example/careers': PILOT,
    };
    const { ask, asked } = crawled(web);
    const failed = (why: string): Answer => ({ kind: 'failed', why });
    const cutShort: Ask = async (address, what, within) => {
      const answer = await ask(address, what, within);
      if (within?.bytes?.[0] === 0) return answer;
      return failed(within?.bytes?.[0] === 100 ? GIVEN_UP : OUT_OF_TIME);
    };
    expect((await findCareers(folder, CRAWL, cutShort)).said.split('\n')).toEqual([
      ...lines(1, [0, 4], [1, 4]),
      `  ${GIVEN_UP}: 1`,
      `  ${OUT_OF_TIME}: 2`,
    ]);
    expect(found()).toEqual({ 'brightwater.example': [] });
    expect(left()).toEqual(['kelpline.example', 'northwind.example', 'tidewater.example']);

    asked.length = 0;
    expect((await findCareers(folder, CRAWL, ask)).said).toContain(
      lines(4, [0, 3], [3, 3]).join('\n'),
    );
    expect(asked.some((page) => page.startsWith('brightwater'))).toBe(false);
    expect(existsSync(join(folder, 'waiting'))).toBe(false);
  });

  it('can go on at once only where it was the time that ended a run', async () => {
    const web = { 'https://kelpline.example/careers': PILOT, 'https://klp.example/careers': PILOT };
    const { ask } = crawled(web);
    const endedBy = async (by: Ask) => (await findCareers(folder, CRAWL, by)).isOutOfTime;
    expect(await endedBy(late)).toBe(true);
    // The archive refuses, and the next run would hear the same.
    expect(await endedBy(() => Promise.resolve({ kind: 'failed', why: GIVEN_UP }))).toBe(false);
    rmSync(join(folder, 'titles.json'));
    expect(await endedBy(late)).toBe(false);
    expect(left()).toHaveLength(2);
    writeTitles(folder, { titles: new Set(['purser']), roles: new Set(['pilot']) });
    expect(await endedBy(ask)).toBe(false);
    expect(left()).toEqual([]);
  });

  it('wait beside those the next file of the index has, and are opened once', async () => {
    const web = { 'https://kelpline.example/careers': PILOT, 'https://klp.example/careers': PILOT };
    const { ask, asked } = crawled(web);
    const [first, next] = sitesOf(web) as [WithJobs, WithJobs];
    write([first]);
    await findCareers(folder, CRAWL, late);
    write([next]);
    await findCareers(folder, CRAWL, late);
    expect(left()).toEqual(['kelpline.example', 'klp.example']);
    // The index is gone through again.
    write([first]);
    await findCareers(folder, CRAWL, ask);
    expect(asked.toSorted()).toEqual(['kelpline.example/careers', 'klp.example/careers']);
    expect(found()).toEqual({ 'kelpline.example': [], 'klp.example': [] });
  });

  it('don’t wait where the archive has no page there any more', async () => {
    crawled({ 'https://kelpline.example/careers': PILOT });
    await findCareers(folder, CRAWL, () => Promise.resolve({ kind: 'gone' }));
    expect(found()).toEqual({});
    expect(left()).toEqual([]);
  });

  it('are found among the others where reading a list breaks', async () => {
    const { ask } = crawled({
      'https://brightwater.example/careers': '',
      'https://kelpline.example/careers': PILOT,
      'https://tidewater.example/careers': '',
    });
    const breaking: Ask = (address, what, within) =>
      within?.bytes?.[0] === 100
        ? ask(address, what, within)
        : Promise.resolve({ kind: 'answered', data: Object.create(null) as unknown });
    expect((await findCareers(folder, CRAWL, breaking)).said.split('\n')).toEqual([
      ...lines(1, [0, 3], [3, 3]),
      '  TypeError: Cannot convert object to primitive value: 2',
    ]);
    expect(found()).toEqual({ 'kelpline.example': [] });
    // Never tried again, as it would go the same way.
    expect(left()).toEqual([]);
  });

  it('are kept before a list is opened, and as the run goes on, in case it’s cut short', async () => {
    const lists = Array.from({ length: 6 }, (_, i) => `https://klp${String(i)}.example/careers`);
    const { ask } = crawled({
      'https://kelpline.example/jobs/night-pilot': '',
      ...Object.fromEntries(lists.map((address) => [address, PILOT])),
    });
    const kept: number[] = [];
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    await findCareers(folder, CRAWL, (...what) => {
      kept.push(Object.keys(found() as object).length);
      now += 11 * 60 * 1000;
      return ask(...what);
    });
    expect(kept[0]).toBe(1);
    expect(kept.at(-1)).toBeGreaterThan(1);
    expect(Object.keys(found() as object)).toHaveLength(7);
  });

  it('go on waiting where there are no titles to tell a list of jobs by', async () => {
    rmSync(join(folder, 'titles.json'));
    const { ask, asked } = crawled({
      'https://kelpline.example/careers': PILOT,
      'https://northwind.example/jobs/night-pilot': '',
    });
    expect((await findCareers(folder, CRAWL, ask)).said.split('\n')).toEqual(
      lines(1, [1, 2], [0, 1]),
    );
    expect(asked).toEqual([]);
    expect(found()).toEqual({ 'northwind.example': [] });
    expect(left()).toEqual(['kelpline.example']);
  });

  it('have the employers with a board that their lists link to noted, with a job there or none', async () => {
    const first = {
      'https://harbours.example/jobs':
        link('https://jobs.ashbyhq.com/Northwind/3f2b8c1e-5a7d-4e90-9b16-2c8d7f4a1e05') +
        link('https://brightwater.bamboohr.com/careers/12') +
        // One the collector doesn't read, and one that's nobody's.
        link('https://tidewater.wd3.myworkdayjobs.com/Pilots/job/Ystad/Night-Pilot_104233') +
        link('https://www.bamboohr.com/pricing'),
      'https://kelpline.example/careers': `${PILOT}<script>fetch("https:\\/\\/boards-api.greenhouse.io\\/v1\\/boards\\/kelpline\\/jobs")</script>`,
    };
    expect((await findCareers(folder, CRAWL, crawled(first).ask)).said).toContain(
      '  The lists link to 2 employers with a board, and to 1 on job systems',
    );
    const linked = {
      employers: [
        { board: 'ashby', name: 'northwind' },
        { board: 'greenhouse', name: 'kelpline' },
      ],
      sites: ['brightwater.bamboohr.com'],
    };
    const byName = (links: Seen) => ({
      ...links,
      employers: links.employers.toSorted((a, b) => a.board.localeCompare(b.board)),
    });
    expect(byName(readLinks(folder, CRAWL))).toEqual(linked);
    expect(found()).toEqual({ 'kelpline.example': [] });

    // The next run adds to them.
    const next = { 'https://klp.example/careers': link('https://jobs.lever.co/klp') };
    await findCareers(folder, CRAWL, crawled(next).ask);
    expect(byName(readLinks(folder, CRAWL))).toEqual({
      ...linked,
      employers: [...linked.employers, { board: 'lever', name: 'klp' }],
    });
  });
});
