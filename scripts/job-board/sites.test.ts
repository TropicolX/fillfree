import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeEntries } from './kept-files';
import { writeTitles } from './known-titles';
import { writeHeadings } from './page-heading';
import { careersAmong, findSites, readSites } from './sites';
import { PARTS, type Seen } from './web-data';
import { jobsPage, webOf } from './web-data.fixture';

/* Which of the sites a crawl saw are employers' own careers sites, from made-up ones. */

const seen = (host: string, more: Partial<Seen> = {}): Seen => ({
  host,
  page: `https://${host}/jobs/1`,
  jobs: 10,
  companies: new Map([['northwind freight', 10]]),
  shapes: new Map([['jobs/*', 10]]),
  ...more,
});
/** So many companies, with as many jobs each. */
const companies = (...jobs: number[]) =>
  new Map(jobs.map((many, i) => [`${String(i)}fold freight`, many]));
/** Companies by these names, with two jobs each. */
const named = (...names: string[]) => ({
  jobs: names.length * 2,
  companies: new Map(names.map((name) => [name, 2])),
});

describe('a careers site', () => {
  it.each([
    ['one employer’s', {}],
    ['one whose pages don’t say whose it is', { companies: new Map() }],
    ['one with a name for each of three parts', { companies: companies(4, 3, 3) }],
    ['one with a few jobs under other names', { jobs: 100, companies: companies(81, 7, 6, 6) }],
    [
      'one with a name for each of its companies',
      named(
        'kelpline gmbh',
        'kelpline',
        'kelpline (france) sas',
        'kelpline-ports ltd',
        'tidewater',
      ),
    ],
    [
      'one with a sign before its name, or marks in it',
      named('“bätköp” ab', 'bätköp oy', 'bätköp-varv', 'bätköp & co', 'tidewater'),
    ],
    [
      'one with fewer of its jobs under an agency’s name than its own',
      { companies: new Map([...companies(6), ['tidewater recruitment', 4]]) },
    ],
    [
      'one whose company is given by an address with an agency’s word in it',
      { companies: new Map([['<https://recruiting.northwind.example/#org>', 10]]) },
    ],
    [
      'one whose company is given by a plain address like that',
      { companies: new Map([['http://northwind.example/recruiting', 10]]) },
    ],
  ])('is %s', (_, more) => {
    expect(careersAmong([seen('careers.northwind.example', more)])).toEqual({
      'careers.northwind.example': ['jobs/*'],
    });
  });

  it.each([
    ['a board of four companies’ jobs', { companies: companies(3, 3, 2, 2) }],
    [
      'a board of companies whose names start with one letter',
      named('s & p', 's-freight', 's. tidewater', 's kelpline'),
    ],
    [
      'a board of companies named in letters without words',
      named('公司一', '公司二', '公司三', '公司四'),
    ],
    ['one where the most of its jobs isn’t enough', { companies: companies(8, 1, 1, 0) }],
    ['an agency’s', { companies: new Map([['tidewater recruitment', 10]]) }],
    [
      'one with half of the jobs that are under a name under agencies’',
      { companies: new Map([...companies(3), ['tidewater staffing', 2], ['confidential', 1]]) },
    ],
    ['an employer’s page on a board', { page: 'https://jobs.lever.co/northwind/1-2-3' }],
    ['one seen without a secure address', { page: 'http://northwind.recruitee.com/o/cook' }],
  ])('isn’t %s', (_, more) => {
    expect(careersAmong([seen('careers.northwind.example', more)])).toEqual({});
  });

  it.each(
    'a an client confidential công empresa for hire hiring http https job our state the university บริษัท'.split(
      ' ',
    ),
  )('isn’t a board of companies for each of their names starting with “%s”', (word) => {
    const board = named(
      ...['northwind', 'tidewater', 'kelpline', 'pike'].map((one) => `${word} ${one}`),
    );
    expect(careersAmong([seen('careers.northwind.example', board)])).toEqual({});
  });

  it('is there once, by the host that had more jobs', () => {
    const among = careersAmong([
      seen('northwind.example', { jobs: 2 }),
      seen('kelpline.example'),
      seen('www.northwind.example', { jobs: 5 }),
    ]);
    expect(Object.keys(among)).toEqual(['www.northwind.example', 'kelpline.example']);
  });

  it('has the three ways most of its jobs’ pages were written, and none that’s one page’s', () => {
    const shapes = new Map([
      ...[['cook', 9] as const, ['crew/*', 2] as const, ['o/*', 1] as const],
      ...[['*', 5] as const, ['jobs/*', 3] as const],
    ]);
    const among = careersAmong([seen('northwind.example', { shapes })]);
    expect(among).toEqual({ 'northwind.example': ['*', 'jobs/*', 'crew/*'] });
  });
});

describe('finding them', () => {
  let folder = '';
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'job-board-'));
  });
  afterEach(() => {
    rmSync(folder, { recursive: true });
  });
  const page = (i: number) =>
    jobsPage(`https://jobs-${String(i)}.northwind.example/crew/1`, { title: 'Cook' });
  const sitesNow = () => JSON.parse(readFileSync(join(folder, 'sites.json'), 'utf8')) as unknown;

  it('reads each file once, and keeps what the ones before a failure had', async () => {
    expect(readSites(folder)).toEqual({ read: [], sites: {} });
    const all = Object.fromEntries(PARTS.map((part, i) => [part, page(i)]));
    const { part_2: _, ...without } = all;
    const first = webOf(without);
    const said: string[] = [];
    const say = (line: string) => said.push(line);
    await expect(findSites(folder, say, first.send)).rejects.toThrow('HTTP 503');
    expect(first.asked).toEqual(['part_0', 'part_1', 'part_2']);
    expect(said).toEqual([
      'Employers on job systems: 0 careers sites, 0 in all',
      'part_0: 1 careers sites, 1 in all',
      'part_1: 1 careers sites, 2 in all',
    ]);
    expect(sitesNow()).toEqual({
      read: ['part_0', 'part_1'],
      sites: {
        'jobs-0.northwind.example': ['crew/*'],
        'jobs-1.northwind.example': ['crew/*'],
      },
    });

    const second = webOf(all);
    await findSites(folder, say, second.send);
    expect(second.asked).toEqual(PARTS.slice(2));
    expect(Object.keys(readSites(folder).sites)).toHaveLength(14);
    const third = webOf(all);
    await findSites(folder, say, third.send);
    expect(third.asked).toEqual([]);
  });

  it('adds what’s been found so far in newer crawls to what there is', async () => {
    const sites = { 'www.northwind.example': ['crew/*'], 'kelpline.example': ['jobs/*'] };
    writeFileSync(join(folder, 'sites.json'), JSON.stringify({ read: PARTS, sites }));
    // Beside them are the links in their pages, which aren't sites.
    mkdirSync(join(folder, 'crawled', 'links'), { recursive: true });
    const found = (name: string, some: object) => {
      writeFileSync(join(folder, 'crawled', `${name}.json`), JSON.stringify(some));
    };
    const said: string[] = [];
    const { send, asked } = webOf({});
    const add = () => findSites(folder, (line) => said.push(line), send);
    const newer = {
      'northwind.example': ['careers/*', 'crew/*'],
      'tidewater.example': ['jobs/*'],
    };
    found('CC-MAIN-2027-05', { 'northwind.example': ['crew/*'] });
    found('CC-MAIN-2027-09', newer);
    await add();
    found('CC-MAIN-2027-09', { ...newer, 'brightwater.example': [] });
    await add();
    const onSystems = (all: number) =>
      `Employers on job systems: 0 careers sites, ${String(all)} in all`;
    expect(said).toEqual([
      onSystems(2),
      'CC-MAIN-2027-05: 1 careers sites, 2 in all',
      'CC-MAIN-2027-05, by a heading: 0 careers sites, 2 in all',
      'CC-MAIN-2027-09: 2 careers sites, 3 in all',
      'CC-MAIN-2027-09, by a heading: 0 careers sites, 3 in all',
      onSystems(3),
      'CC-MAIN-2027-05: 1 careers sites, 3 in all',
      'CC-MAIN-2027-05, by a heading: 0 careers sites, 3 in all',
      'CC-MAIN-2027-09: 3 careers sites, 4 in all',
      'CC-MAIN-2027-09, by a heading: 0 careers sites, 4 in all',
    ]);
    expect(asked).toEqual([]);
    // How its pages are written now comes first, and how they were still tells one of its jobs.
    expect(readSites(folder).sites).toEqual({
      'www.northwind.example': ['careers/*', 'crew/*'],
      'kelpline.example': ['jobs/*'],
      'tidewater.example': ['jobs/*'],
      'brightwater.example': [],
    });
  });

  it('adds the websites of those with jobs on a job system', async () => {
    writeFileSync(
      join(folder, 'sites.json'),
      JSON.stringify({ read: PARTS, sites: { 'kelpline.example': ['jobs/*'] } }),
    );
    const job = { job: '1', title: 'Night Pilot' };
    const site = (
      name: string,
      website?: string,
      jobs: object = { 1: { said: '', readAt: 1, job } },
    ) => [
      `www.workatastartup.com/${name}`,
      { readAt: 1, triedAt: 1, company: name, jobs, ...(website !== undefined && { website }) },
    ];
    writeEntries(join(folder, 'systems'), [
      site('northwind', 'https://northwind.example/about'),
      // Two of one website are one site, with "www." and without.
      site('northwind air', 'https://www.northwind.example/'),
      site('kelpline', 'https://www.kelpline.example/'),
      site('none open', 'https://tidewater.example/', {}),
      site('says none'),
      // A page about it on a site with one for every company isn't its own.
      site('harbour', 'https://www.linkedin.com/company/harbour'),
      site('on a board', 'https://jobs.lever.co/harbour'),
    ] as [string, unknown][]);
    const said: string[] = [];
    await findSites(folder, (line) => said.push(line), webOf({}).send);
    expect(said).toEqual(['Employers on job systems: 2 careers sites, 2 in all']);
    expect(readSites(folder).sites).toEqual({
      'kelpline.example': ['jobs/*'],
      'www.northwind.example': [],
    });
  });

  it('adds those with a page there whose heading is like a title on the board', async () => {
    const crawl = 'CC-MAIN-2027-09';
    writeFileSync(join(folder, 'sites.json'), JSON.stringify({ read: PARTS, sites: {} }));
    mkdirSync(join(folder, 'crawled'));
    writeFileSync(join(folder, 'crawled', `${crawl}.json`), '{"northwind.example":["crew/*"]}');
    const headed = (
      host: string,
      heading: string,
      address = `https://${host}/jobs/1`,
    ): [string, [string, string]] => [host, [address, heading]];
    writeHeadings(
      join(folder, 'crawled'),
      crawl,
      Object.fromEntries([
        headed('kelpline.example', 'Night Pilot'),
        headed('www.kelpline.example', 'Night Pilot'),
        // Its lists for search engines have jobs, written as they were.
        headed('www.northwind.example', 'Night Pilot'),
        headed('tidewater.example', 'Our boats'),
        headed(
          'jobs.lever.co',
          'Night Pilot',
          'https://jobs.lever.co/kelpline/1f2e3d4c-0000-4000-8000-000000000000',
        ),
      ]),
    );
    const said: string[] = [];
    const add = () => findSites(folder, (line) => said.push(line), webOf({}).send);
    // There's nothing to tell a title by yet.
    await add();
    expect(said.at(-1)).toBe(`${crawl}, by a heading: 0 careers sites, 1 in all`);
    writeTitles(folder, { titles: new Set(['night pilot']), roles: new Set() });
    await add();
    expect(said.at(-1)).toBe(`${crawl}, by a heading: 2 careers sites, 2 in all`);
    expect(readSites(folder).sites).toEqual({
      'northwind.example': ['crew/*'],
      'www.kelpline.example': [],
    });
  });

  it('reads every file again where only those with a software job were kept, and keeps them', async () => {
    const hosts = ['www.jobs-3.northwind.example', 'careers.kelpline.example'];
    writeFileSync(join(folder, 'sites.json'), JSON.stringify({ read: [...PARTS], hosts }));
    const web = webOf(Object.fromEntries(PARTS.map((part, i) => [part, page(i)])));
    await findSites(folder, () => undefined, web.send);
    expect(web.asked).toEqual(PARTS);
    const { sites } = readSites(folder);
    expect(Object.keys(sites)).toHaveLength(15);
    // By the name it had, as what's kept of it goes by that.
    expect(sites).toMatchObject({
      'www.jobs-3.northwind.example': ['crew/*'],
      'careers.kelpline.example': [],
    });
    expect(sites).not.toHaveProperty(['jobs-3.northwind.example']);
  });
});
