import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { careersAmong, findSites, readSites } from './sites';
import { PARTS, type Seen } from './web-data';
import { jobsPage, webOf } from './web-data.fixture';

/* Which of the sites a crawl saw are employers' own careers sites, from made-up ones. */

const seen = (host: string, more: Partial<Seen> = {}): Seen => ({
  host,
  page: `https://${host}/jobs/1`,
  jobs: 10,
  software: 2,
  companies: new Map([['northwind freight', 10]]),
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
    ['one employer’s with a software job', {}],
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
    expect(careersAmong([seen('careers.northwind.example', more)])).toEqual([
      'careers.northwind.example',
    ]);
  });

  it.each([
    ['one with no software job', { software: 0 }],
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
    expect(careersAmong([seen('careers.northwind.example', more)])).toEqual([]);
  });

  it.each(
    'a an client confidential công empresa for hire hiring http https job our state the university บริษัท'.split(
      ' ',
    ),
  )('isn’t a board of companies for each of their names starting with “%s”', (word) => {
    const board = named(
      ...['northwind', 'tidewater', 'kelpline', 'pike'].map((one) => `${word} ${one}`),
    );
    expect(careersAmong([seen('careers.northwind.example', board)])).toEqual([]);
  });

  it('is there once, by the host that had more software jobs', () => {
    expect(
      careersAmong([
        seen('northwind.example', { software: 2 }),
        seen('kelpline.example'),
        seen('www.northwind.example', { software: 5 }),
      ]),
    ).toEqual(['www.northwind.example', 'kelpline.example']);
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
    jobsPage(`https://jobs-${String(i)}.northwind.example/1`, { title: 'Software Engineer' });

  it('reads each file once, and keeps what the ones before a failure had', async () => {
    expect(readSites(folder)).toEqual({ read: [], hosts: [] });
    const all = Object.fromEntries(PARTS.map((part, i) => [part, page(i)]));
    const { part_2: _, ...without } = all;
    const first = webOf(without);
    const said: string[] = [];
    const say = (line: string) => said.push(line);
    await expect(findSites(folder, say, first.send)).rejects.toThrow('HTTP 503');
    expect(first.asked).toEqual(['part_0', 'part_1', 'part_2']);
    expect(said).toEqual([
      'part_0: 1 careers sites, 1 in all',
      'part_1: 1 careers sites, 2 in all',
    ]);
    expect(JSON.parse(readFileSync(join(folder, 'sites.json'), 'utf8'))).toEqual({
      read: ['part_0', 'part_1'],
      hosts: ['jobs-0.northwind.example', 'jobs-1.northwind.example'],
    });

    const second = webOf(all);
    await findSites(folder, say, second.send);
    expect(second.asked).toEqual(PARTS.slice(2));
    expect(readSites(folder).hosts).toHaveLength(14);
    const third = webOf(all);
    await findSites(folder, say, third.send);
    expect(third.asked).toEqual([]);
  });
});
