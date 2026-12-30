import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GIVEN_UP, OUT_OF_TIME, type Answer, type Ask } from './ask';
import type { Seen } from './crawl';
import { findCareers } from './crawl-careers';
import { looksLikeList, type WithJobs } from './crawl-pages';
import { readEntries } from './kept-files';
import { writeTitles } from './known-titles';
import { readHeadings } from './page-heading';
import { readLinks } from './page-links';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'crawl-careers-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

const CRAWL = 'CC-MAIN-2027-09';
const FILE = `crawl-data/${CRAWL}/0.warc.gz`;

/** A page with a job at a company on it, none where it's not said. */
const jobAt = (company?: string) => {
  const hiringOrganization = company === undefined ? undefined : { name: company };
  const job = { '@type': 'JobPosting', title: 'Night Pilot', hiringOrganization };
  return `<script type="application/ld+json">${JSON.stringify(job)}</script>`;
};
const NO_JOB = '<h1>Night Pilot</h1>';

/** What each page of the web had when the crawl read it, by its address. */
type Web = Record<string, string>;

/**
 * Has the folder say where a crawl has some pages, three of a site at most and its list, and gives
 * what the archive answers. Each page is by itself there, 100 bytes on from the one before.
 */
function crawled(web: Web, share = '1-of-1', pages: Record<string, number> = {}) {
  const all = Object.entries(web);
  const sites = [...Map.groupBy(all.keys(), (i) => new URL(all[i]?.[0] ?? '').host)].map(
    ([host, theirs]): WithJobs => {
      const at = theirs.map((i) => ({ address: all[i]?.[0] ?? '', file: FILE, from: i * 100 }));
      const isList = ({ address }: { address: string }) =>
        looksLikeList(host, new URL(address).pathname);
      const some = at.filter((page) => !isList(page)).map((page) => ({ ...page, length: 90 }));
      const list = at.find(isList);
      return {
        ...{ host, pages: pages[host] ?? some.length, some: some.slice(0, 3) },
        ...(list && { list: { ...list, length: 90 } }),
      };
    },
  );
  mkdirSync(join(folder, 'pages'), { recursive: true });
  writeFileSync(join(folder, 'pages', `${share}.json`), JSON.stringify(sites));
  const asked: string[] = [];
  const ask: Ask = (address, what, { bytes: [from, to] = [0, 0] } = {}) => {
    expect([address, what, to - from]).toEqual([
      `https://data.commoncrawl.org/${FILE}`,
      'file',
      89,
    ]);
    const [url = '', page] = all[from / 100] ?? [];
    asked.push(url.replace('https://', ''));
    const record = `WARC/1.0\r\nWARC-Type: response\r\n\r\nHTTP/1.1 200 OK\r\n\r\n${page ?? ''}`;
    return Promise.resolve({ kind: 'answered', data: record });
  };
  return { ask, asked };
}

const found = (): unknown => JSON.parse(readFileSync(join(folder, `${CRAWL}.json`), 'utf8'));
/** The hosts of the careers sites among some pages. */
const hosts = async (web: Web) => {
  await findCareers(folder, CRAWL, crawled(web).ask);
  return Object.keys(found() as object).toSorted();
};
const LINKS_NOBODY = '  Their pages link to 0 employers with a board, and to 0 on job systems';
const headed = (many: number) =>
  `  ${String(many)} with no job by their data have a page whose heading says what its address says`;
const left = () => [...readEntries(join(folder, 'waiting')).keys()].toSorted();

describe('the careers sites in a crawl', () => {
  it('are those with a job on a page that looks like one’s, with how its address is written', async () => {
    const { ask } = crawled({
      'https://brightwater.example/careers/night-pilot': NO_JOB,
      'https://northwind.example/jobs/night-pilot-104233': jobAt('Northwind Freight'),
      'https://northwind.example/jobs/purser-104232': NO_JOB,
      'https://northwind.example/jobs/ships-cook-104235': jobAt('Northwind Freight'),
    });
    expect((await findCareers(folder, CRAWL, ask)).split('\n')).toEqual([
      `${CRAWL}: 1 careers sites; 2 of the 2 sites that waited were looked at`,
      LINKS_NOBODY,
      headed(1),
    ]);
    expect(found()).toEqual({ 'northwind.example': ['jobs/*'] });
  });

  it('are one employer’s, or its site’s own among others', async () => {
    const on = (host: string, ...companies: (string | undefined)[]): Web =>
      Object.fromEntries(
        companies.map((name, i) => [`https://${host}/jobs/pilot-${String(i)}`, jobAt(name)]),
      );
    const its = {
      ...on('careers.kelpline.example', 'Kelpline', 'Kelpline Ports', 'Tidewater'),
      ...on('klp.example', 'QUIET HARBOUR', 'Quiet Harbour GmbH'),
      ...on('tidewater.co.uk', 'Tidewater Nets', 'Brightwater'),
    };
    const others = {
      ...on('harbourjobs.example', 'Kelpline', 'Tidewater', 'Brightwater'),
      ...on('nobody.example', undefined, undefined),
      ...on('pilots.example', 'Kelpline', 'Tidewater', 'Kelpline'),
      // The page between has no job by now.
      ...on('quiet.example', 'Kelpline'),
      'https://quiet.example/jobs/pilot-1': NO_JOB,
      'https://quiet.example/jobs/pilot-2': jobAt('Tidewater'),
      // The boards themselves are read already.
      'https://jobs.lever.co/kelpline/3f2b8c1e-5a7d-4e90-9b16-2c8d7f4a1e05': jobAt('Kelpline'),
    };
    expect(await hosts({ ...its, ...others })).toEqual([
      'careers.kelpline.example',
      'klp.example',
      'tidewater.co.uk',
    ]);
  });

  it('are found with as few pages opened as tell, those with the most first', async () => {
    const pages = ['night-pilot', 'purser-2', 'ships-cook'];
    const on = (host: string, page: string) =>
      Object.fromEntries(pages.map((name) => [`https://${host}/jobs/${name}`, page]));
    const web = {
      ...on('few.example', NO_JOB),
      ...on('www.kelpline.example', jobAt('Kelpline')),
      ...on('kelpline.example', jobAt('Kelpline')),
    };
    const many = { 'www.kelpline.example': 40, 'kelpline.example': 5 };
    const { ask, asked } = crawled(web, '1-of-1', many);
    // One after another, to see the order: the first answers before the next is asked for.
    let last: Promise<unknown> = Promise.resolve();
    const inTurn: Ask = (...what) => {
      const answer = last.then(() => ask(...what));
      last = answer;
      return answer;
    };
    await findCareers(folder, CRAWL, inTurn);
    // Nothing more of a site without a job on its first page.
    expect(asked.filter((page) => page.startsWith('few'))).toEqual([
      'few.example/jobs/night-pilot',
    ]);
    expect(asked[0]).toBe('www.kelpline.example/jobs/night-pilot');
    expect(Object.keys(found() as object)).toHaveLength(1);
  });

  it('are opened once, where a site’s pages are in two files of the index', async () => {
    const on = (host: string, ...pages: string[]) =>
      Object.fromEntries(pages.map((page) => [`https://${host}/jobs/${page}`, jobAt('Kelpline')]));
    const web = {
      ...on('tidewater.example', 'ships-boy', 'ships-cook', 'ships-diver'),
      ...on('klp.example', 'night-pilot'),
      ...on('klp.example', 'purser-2', 'ships-cook', 'ships-diver'),
    };
    const { ask, asked } = crawled(web);
    // As one share of the index has it, and as the next does.
    const [other, site] = JSON.parse(
      readFileSync(join(folder, 'pages', '1-of-1.json'), 'utf8'),
    ) as [WithJobs, WithJobs];
    const at = (i: number) => ({
      address: Object.keys(web)[i],
      file: FILE,
      from: i * 100,
      length: 90,
    });
    const write = (share: string, sites: unknown[]) => {
      writeFileSync(join(folder, 'pages', `${share}.json`), JSON.stringify(sites));
    };
    write('1-of-1', [other, { ...site, pages: 1, some: [at(3)] }]);
    write('2-of-2', [{ ...site, pages: 3, some: [at(4), at(5), at(6)] }]);
    expect(await findCareers(folder, CRAWL, ask)).toContain('2 of the 2 sites that waited');
    // It has four, one more than the other.
    expect(asked[0]).toBe('klp.example/jobs/night-pilot');
    expect(asked.filter((page) => page.startsWith('klp')).toSorted()).toEqual([
      'klp.example/jobs/night-pilot',
      'klp.example/jobs/purser-2',
      'klp.example/jobs/ships-cook',
    ]);
  });

  it('are opened once, where the index was gone through again while they waited', async () => {
    const web = { 'https://kelpline.example/jobs/night-pilot': jobAt('Kelpline') };
    const late: Ask = () => Promise.resolve({ kind: 'failed', why: OUT_OF_TIME });
    crawled(web);
    await findCareers(folder, CRAWL, late);
    expect(left()).toEqual(['kelpline.example']);
    const { ask, asked } = crawled(web);
    await findCareers(folder, CRAWL, ask);
    expect(asked).toEqual(['kelpline.example/jobs/night-pilot']);
    expect(found()).toEqual({ 'kelpline.example': ['jobs/*'] });
  });

  it('wait for the next run where this one has no time for them, or can’t read them', async () => {
    const web = {
      'https://brightwater.example/jobs/night-pilot': jobAt('Brightwater'),
      'https://kelpline.example/jobs/night-pilot': jobAt('Kelpline'),
      'https://northwind.example/jobs/night-pilot': jobAt('Northwind Freight'),
      'https://northwind.example/jobs/ships-cook': jobAt('Northwind Freight'),
      'https://tidewater.example/jobs/ships-cook': jobAt('Tidewater'),
    };
    const { ask, asked } = crawled(web);
    const failed = (why: string): Answer => ({ kind: 'failed', why });
    const cutShort: Ask = async (address, what, within) => {
      const answer = await ask(address, what, within);
      if (within?.bytes?.[0] === 0) return answer;
      return failed(within?.bytes?.[0] === 100 ? GIVEN_UP : OUT_OF_TIME);
    };
    const said = await findCareers(folder, CRAWL, cutShort);
    expect(said.split('\n')).toEqual([
      `${CRAWL}: 1 careers sites; 1 of the 4 sites that waited were looked at`,
      LINKS_NOBODY,
      headed(0),
      `  ${OUT_OF_TIME}: 2`,
      `  ${GIVEN_UP}: 1`,
    ]);
    expect(found()).toEqual({ 'brightwater.example': ['jobs/*'] });
    expect(left()).toEqual(['kelpline.example', 'northwind.example', 'tidewater.example']);
    expect(existsSync(join(folder, 'pages'))).toBe(false);

    asked.length = 0;
    expect(await findCareers(folder, CRAWL, ask)).toContain(
      `${CRAWL}: 4 careers sites; 3 of the 3 sites that waited were looked at`,
    );
    expect(asked.some((page) => page.startsWith('brightwater'))).toBe(false);
    // Nothing's left, so there's nothing to go on with.
    expect(existsSync(join(folder, 'waiting'))).toBe(false);
  });

  it('are found among the others where reading a page of one breaks', async () => {
    const { ask } = crawled({
      'https://brightwater.example/jobs/night-pilot': '',
      'https://kelpline.example/jobs/night-pilot': jobAt('Kelpline'),
      'https://tidewater.example/jobs/night-pilot': '',
    });
    const breaking: Ask = (address, what, within) =>
      within?.bytes?.[0] === 100
        ? ask(address, what, within)
        : Promise.resolve({ kind: 'answered', data: Object.create(null) as unknown });
    expect((await findCareers(folder, CRAWL, breaking)).split('\n')).toEqual([
      `${CRAWL}: 1 careers sites; 3 of the 3 sites that waited were looked at`,
      LINKS_NOBODY,
      headed(0),
      '  TypeError: Cannot convert object to primitive value: 2',
    ]);
    expect(found()).toEqual({ 'kelpline.example': ['jobs/*'] });
    // Never tried again, as it would go the same way.
    expect(left()).toEqual([]);
  });

  it('are found once, with “www.” and without', async () => {
    const web = (...sites: string[]): Web =>
      Object.fromEntries(
        sites.map((site) => [`https://${site}/jobs/night-pilot`, jobAt('Kelpline')]),
      );
    const names = ['klp.example', 'www.kelpline.example'];
    await findCareers(folder, CRAWL, crawled(web(...names)).ask);
    const again = crawled(web('www.klp.example', 'kelpline.example'));
    await findCareers(folder, CRAWL, again.ask);
    expect(again.asked).toEqual([]);
    expect(Object.keys(found() as object)).toEqual(names);
  });

  it('have the employers with a board that their pages link to noted, with a job there or none', async () => {
    const link = (at: string) => `<a href="https://${at}">Night Pilot</a>`;
    const first = {
      'https://harbours.example/jobs/night-pilot':
        NO_JOB +
        link('jobs.ashbyhq.com/Northwind/3f2b8c1e-5a7d-4e90-9b16-2c8d7f4a1e05') +
        link('brightwater.bamboohr.com/careers/12') +
        // One the collector doesn't read, and one that's nobody's.
        link('tidewater.wd3.myworkdayjobs.com/Pilots/job/Ystad/Night-Pilot_104233') +
        link('www.bamboohr.com/pricing'),
      'https://kelpline.example/jobs/night-pilot': jobAt('Kelpline'),
      'https://kelpline.example/jobs/purser-2': `${jobAt(
        'Kelpline',
      )}<script>fetch("https:\\/\\/boards-api.greenhouse.io\\/v1\\/boards\\/kelpline\\/jobs")</script>`,
    };
    expect((await findCareers(folder, CRAWL, crawled(first).ask)).split('\n')[1]).toBe(
      '  Their pages link to 2 employers with a board, and to 1 on job systems',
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

    // The next run adds to them.
    const next = { 'https://klp.example/jobs/night-pilot': link('jobs.lever.co/klp') };
    await findCareers(folder, CRAWL, crawled(next).ask);
    expect(byName(readLinks(folder, CRAWL))).toEqual({
      ...linked,
      employers: [...linked.employers, { board: 'lever', name: 'klp' }],
    });
  });

  it('have a page without a job’s data noted, where its heading says what its address says', async () => {
    const first = {
      'https://brightwater.example/careers/night-pilot': NO_JOB,
      'https://brightwater.example/careers/purser': '<h1>Purser</h1>',
      'https://kelpline.example/jobs/night-pilot': jobAt('Kelpline'),
      'https://kelpline.example/jobs/purser': '<h1>Purser</h1>',
      'https://quiet.example/careers/our-harbour': '<h1>Working here</h1>',
    };
    await findCareers(folder, CRAWL, crawled(first).ask);
    const its = {
      'brightwater.example': ['https://brightwater.example/careers/night-pilot', 'Night Pilot'],
    };
    expect(readHeadings(folder, CRAWL)).toEqual(its);

    // The next run adds to them.
    const next = { 'https://klp.example/jobs/diver': '<h1>Diver</h1>' };
    expect(await findCareers(folder, CRAWL, crawled(next).ask)).toContain(headed(2));
    expect(readHeadings(folder, CRAWL)).toEqual({
      ...its,
      'klp.example': ['https://klp.example/jobs/diver', 'Diver'],
    });
  });

  describe('that it has nothing but a list of', () => {
    const TITLES = { titles: new Set(['purser']), roles: new Set(['pilot']) };
    const link = (to: string, says = 'Read more') => `<a href="${to}">${says}</a>`;
    const PILOT = link('/careers/night-pilot');
    beforeEach(() => {
      writeTitles(folder, TITLES);
    });

    it('are those whose list links to a job, by the titles there are', async () => {
      const web = {
        'https://brightwater.example/careers': link('/careers/our-culture') + link('/pilot'),
        'https://careers.klp.example/': link('/night-pilot'),
        'https://kelpline.example/careers': PILOT + link('/careers/7', 'Purser'),
        // One that finds people for others, and a page that another site's jobs are on.
        'https://pike.example/jobs': `<title>Pike and Harrow | Staffing</title>${link('/jobs/night-pilot')}`,
        'https://quiet.example/jobs': link('https://tidewater.example/jobs/night-pilot'),
      };
      const { ask, asked } = crawled(web);
      expect((await findCareers(folder, CRAWL, ask)).split('\n')).toEqual([
        `${CRAWL}: 2 careers sites; 5 of the 5 sites that waited were looked at`,
        LINKS_NOBODY,
        headed(0),
      ]);
      // With nothing of how its jobs' pages are written, as none of those was seen.
      expect(found()).toEqual({ 'careers.klp.example': [], 'kelpline.example': [] });
      expect(asked).toHaveLength(5);
      expect(left()).toEqual([]);
    });

    it('have the employers with a board that it links to noted, though it has no job', async () => {
      const board = link('https://jobs.lever.co/klp', 'Our jobs');
      const said = await findCareers(
        folder,
        CRAWL,
        crawled({ 'https://klp.example/careers': board }).ask,
      );
      expect(said).toContain('link to 1 employers with a board');
      expect(readLinks(folder, CRAWL).employers).toEqual([{ board: 'lever', name: 'klp' }]);
      expect(found()).toEqual({});
    });

    it('are gone by their jobs’ pages instead, where another file of the index has those', async () => {
      const web = {
        'https://kelpline.example/careers': PILOT,
        'https://kelpline.example/careers/night-pilot': jobAt('Kelpline'),
      };
      const { ask, asked } = crawled(web);
      const file = join(folder, 'pages', '1-of-1.json');
      const [site] = JSON.parse(readFileSync(file, 'utf8')) as [WithJobs];
      const { list, ...pages } = site;
      for (const shares of [
        [{ host: site.host, pages: 0, some: [], list }, pages],
        [pages, { host: site.host, pages: 0, some: [], list }],
      ]) {
        mkdirSync(join(folder, 'pages'), { recursive: true });
        writeFileSync(file, JSON.stringify(shares));
        rmSync(join(folder, `${CRAWL}.json`), { force: true });
        await findCareers(folder, CRAWL, ask);
        expect(found()).toEqual({ 'kelpline.example': ['careers/*'] });
      }
      expect(asked).toEqual(Array(2).fill('kelpline.example/careers/night-pilot'));
    });

    it('keep their list from one run to the next, whichever file of the index has it', async () => {
      const { ask } = crawled({ 'https://kelpline.example/careers': PILOT });
      const late: Ask = () => Promise.resolve({ kind: 'failed', why: OUT_OF_TIME });
      await findCareers(folder, CRAWL, late);
      expect(left()).toEqual(['kelpline.example']);
      // The next file of it has a site with none.
      crawled({ 'https://klp.example/jobs/purser-2': NO_JOB });
      await findCareers(folder, CRAWL, late);
      expect(left()).toEqual(['klp.example', 'kelpline.example'].toSorted());
      await findCareers(folder, CRAWL, ask);
      expect(found()).toEqual({ 'kelpline.example': [] });
    });

    it('are opened after those with a job’s page', async () => {
      const { ask, asked } = crawled({
        'https://kelpline.example/careers': PILOT,
        'https://klp.example/careers': PILOT,
        'https://northwind.example/jobs/night-pilot': NO_JOB,
      });
      await findCareers(folder, CRAWL, ask);
      expect(asked[0]).toBe('northwind.example/jobs/night-pilot');
    });

    it('go on waiting where there are no titles to tell a job by', async () => {
      rmSync(join(folder, 'titles.json'));
      const { ask, asked } = crawled({
        'https://kelpline.example/careers': PILOT,
        'https://northwind.example/jobs/night-pilot': jobAt('Northwind'),
      });
      expect(await findCareers(folder, CRAWL, ask)).toContain(
        '1 careers sites; 1 of the 2 sites that waited',
      );
      expect(asked).toEqual(['northwind.example/jobs/night-pilot']);
      expect(left()).toEqual(['kelpline.example']);
      writeTitles(folder, TITLES);
      await findCareers(folder, CRAWL, ask);
      expect(found()).toEqual({ 'kelpline.example': [], 'northwind.example': ['jobs/*'] });
    });
  });

  it('are none where the archive hasn’t the page any more', async () => {
    crawled({ 'https://kelpline.example/jobs/night-pilot': '' });
    const gone: Ask = () => Promise.resolve({ kind: 'gone' });
    expect(await findCareers(folder, CRAWL, gone)).toContain('1 of the 1 sites');
    expect(found()).toEqual({});
  });
});
