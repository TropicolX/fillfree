import { describe, expect, it } from 'vitest';
import { employerBoard } from '../feed/employer-board';
import { Job, type JobInput } from '../jobs/job';
import { asksOf } from '../jobs/fit/asks';
import type { BoardEmployer, BoardJob } from './job';
import { isOnBoard, keptElsewhere, listedFrom } from './listed';
import { openTable, tableOf } from './table';

const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const HOUR = 3_600_000;

const job = (id: string, over: Partial<BoardJob> = {}): BoardJob => ({
  job: id,
  title: 'Software Engineer',
  places: [],
  countries: [],
  regions: [],
  remote: false,
  ...over,
});
/** An employer's jobs as the page lists them, from a table of them. */
const listedOf = (jobs: BoardJob[], employer: BoardEmployer = NORTHWIND) => {
  const { jobAt } = openTable(tableOf([{ employer, jobs }]));
  return jobs.flatMap((_, at) => {
    const filed = jobAt(at);
    return filed === undefined ? [] : [listedFrom(filed)];
  });
};
/** One kept from another source than its employer's own board. */
const elsewhere = (sourceId: string, over: Partial<JobInput> = {}) =>
  Job.parse({
    ...{ id: `mine ${sourceId}`, createdAt: 0, updatedAt: 0, source: 'himalayas', sourceId },
    ...{ title: 'Software Engineer', company: 'Northwind Freight Ltd', place: 'Ystad' },
    listing: 'https://himalayas.app/companies/northwind/jobs/software-engineer',
    ...over,
  });

describe('the board’s jobs on the Jobs page', () => {
  it('have what a job has, and what the board says beyond it', () => {
    const jobs = listedOf([
      job('1', {
        places: ['Ystad, Sweden', 'Remote, Europe'],
        countries: ['SE'],
        regions: ['europe'],
        remote: true,
        postedAt: 5 * HOUR,
        workplace: 'hybrid',
        pay: { currency: 'SEK', min: 100, per: 'month' },
        visa: 'yes',
        relocation: true,
        asks: asksOf({ title: 'Software Engineer', company: 'Northwind Freight', place: '' }, [
          { headings: ['What you’ll bring'], lines: ['1 year of experience', 'Fluent Danish'] },
        ]),
        foundAt: 7_000,
      }),
      job('2'),
    ]);
    expect(jobs).toEqual([
      {
        id: 'board|ashby|northwind/1',
        source: 'ashby',
        sourceId: 'northwind/1',
        title: 'Software Engineer',
        company: 'Northwind Freight',
        place: 'Ystad, Sweden; Remote, Europe',
        listing: 'https://jobs.ashbyhq.com/northwind/1',
        createdAt: 5 * HOUR,
        updatedAt: 5 * HOUR,
        postedAt: 5 * HOUR,
        workplace: 'hybrid',
        pay: { currency: 'SEK', min: 100, per: 'month' },
        foundAt: 7_000,
        onBoard: true,
        said: {
          countries: ['SE'],
          regions: ['europe'],
          remote: true,
          visa: 'yes',
          relocation: true,
          years: 1,
          languages: ['Danish'],
        },
        application: { state: 'unknown' },
        alsoOn: [],
        match: '',
        listed: ['ashby|northwind/1'],
      },
      expect.objectContaining({ id: 'board|ashby|northwind/2', place: '', createdAt: 0 }),
    ]);
    // Said nowhere, so not said here.
    for (const key of ['postedAt', 'workplace', 'pay', 'foundAt']) {
      expect(jobs[1]).not.toHaveProperty(key);
    }
    expect(jobs[1]?.said).toStrictEqual({ countries: [], regions: [], remote: false });
  });

  it('say no more of many places than the feed keeps', () => {
    const [many] = listedOf([job('1', { places: ['Ystad, '.repeat(30), 'Haarlem, '.repeat(30)] })]);
    expect(many?.place).toHaveLength(300);
  });

  it('say whose employer is licensed to sponsor, where it is', () => {
    const licensed = { GB: 'Northwind Freight UK Ltd' };
    const jobs = listedOf([job('1', { countries: ['GB'] }), job('2')], { ...NORTHWIND, licensed });
    expect(jobs.map(({ said }) => said.licensed)).toEqual([licensed, undefined]);
  });

  it('go by the names the feed gives a job from the same board', async () => {
    const employer = {
      board: 'lever' as const,
      name: 'harbour',
      company: 'Harbour',
      eu: true as const,
    };
    const [board] = listedOf([job('a-1')], employer);
    const answer = [{ id: 'a-1', text: 'Software Engineer', categories: {}, hostedUrl: '' }];
    const [feed] = await employerBoard(employer).jobs(() => Promise.resolve(Response.json(answer)));
    expect(feed).toMatchObject({
      source: board?.source,
      sourceId: board?.sourceId,
      listing: board?.listing,
    });
  });

  it('go on to their employer’s page where they’re from the New Grad list, by its link', () => {
    const employer = { board: 'new-grad' as const, name: 'harbour', company: 'Harbour' };
    expect(listedOf([job('4k2')], employer)).toMatchObject([
      {
        id: 'board|new-grad|harbour/4k2',
        source: 'new-grad',
        listing: 'https://go.vansh.nyc/4k2',
      },
    ]);
  });

  it('have their page on their employer’s own site where they’re from there', () => {
    const employer = {
      board: 'careers' as const,
      name: 'careers.harbour.example',
      company: 'Harbour',
    };
    const one = 'us/en/job/R7/Software-Engineer?team=2';
    expect(listedOf([job(one)], employer)).toMatchObject([
      {
        id: `board|careers|careers.harbour.example/${one}`,
        source: 'careers',
        listing: `https://careers.harbour.example/${one}`,
      },
    ]);
  });

  it('have their page on Himalayas where they’re from there, by its own link', () => {
    const employer = { board: 'himalayas' as const, name: 'harbour', company: 'Harbour' };
    expect(listedOf([job('route-engineer')], employer)).toMatchObject([
      {
        id: 'board|himalayas|harbour/route-engineer',
        source: 'himalayas',
        listing: 'https://himalayas.app/companies/harbour/jobs/route-engineer?utm_source=api',
      },
    ]);
  });

  it('have their page on Work at a Startup where they’re from there', () => {
    const employer = { board: 'work-at-a-startup' as const, name: 'harbour', company: 'Harbour' };
    expect(listedOf([job('4021')], employer)).toMatchObject([
      {
        id: 'board|work-at-a-startup|harbour/4021',
        source: 'work-at-a-startup',
        listing: 'https://www.workatastartup.com/jobs/4021',
      },
    ]);
  });

  it('have the other boards they’re on, each with its page there', () => {
    const also = [
      { board: 'work-at-a-startup' as const, name: 'harbour', job: '4021' },
      { board: 'himalayas' as const, name: 'harbour-ferries', job: 'purser' },
    ];
    expect(listedOf([{ ...job('a-1'), also }])).toMatchObject([
      {
        source: 'ashby',
        alsoOn: [
          {
            ...{ source: 'work-at-a-startup', sourceId: 'harbour/4021' },
            listing: 'https://www.workatastartup.com/jobs/4021',
          },
          {
            ...{ source: 'himalayas', sourceId: 'harbour-ferries/purser' },
            listing: 'https://himalayas.app/companies/harbour-ferries/jobs/purser?utm_source=api',
          },
        ],
        listed: [
          expect.stringMatching(/^ashby\|/),
          ...['work-at-a-startup|harbour/4021', 'himalayas|harbour-ferries/purser'],
        ],
      },
    ]);
    expect(listedOf([job('a-1')])).toMatchObject([{ alsoOn: [] }]);
  });

  it('link to Startup Jobs by the address it gave, and go by the number in it', () => {
    const employer = { board: 'startup-jobs' as const, name: 'harbour', company: 'Harbour' };
    const at = 'route-engineer-harbour-71?utm_source=mine';
    expect(listedOf([job(at)], employer)).toMatchObject([
      {
        id: 'board|startup-jobs|71',
        source: 'startup-jobs',
        sourceId: '71',
        listing: 'https://startup.jobs/route-engineer-harbour-71?utm_source=mine',
      },
    ]);
  });

  it('are told from the ones kept', () => {
    expect(listedOf([job('1')]).map(isOnBoard)).toEqual([true]);
    expect(isOnBoard(elsewhere('9'))).toBe(false);
  });
});

describe('the board’s jobs they’ve kept from another source', () => {
  const ids = (jobs: readonly BoardJob[], kept: readonly Job[], employer = NORTHWIND) =>
    keptElsewhere(listedOf([...jobs], employer), kept).map(({ sourceId }) => sourceId);

  it('are the ones with the same title at the same company, where they could be there', () => {
    const jobs = [
      job('1', { places: ['Ystad, Sweden'] }),
      job('2', { title: 'Data Engineer', places: ['Ystad, Sweden'] }),
    ];
    expect(ids(jobs, [elsewhere('9')])).toEqual(['northwind/1']);
    expect(ids(jobs, [])).toEqual([]);
  });

  it('are none where the two can’t be one, or there are two it could be', () => {
    const others = Array.from({ length: 20 }, (_, n) => ({
      ...{ source: `source ${String(n)}`, sourceId: '1' },
      listing: 'https://example.com/jobs/1',
    }));
    const other: [string, Job[]][] = [
      ['title', [elsewhere('9', { title: 'Software Engineer, Tides' })]],
      ['company', [elsewhere('9', { company: 'Harbour Ferries' })]],
      ['place', [elsewhere('9', { place: 'Haarlem' })]],
      ['name on the same board', [elsewhere('northwind/9', { source: 'ashby' })]],
      ['two kept', [elsewhere('9'), elsewhere('8')]],
      ['no room for another', [elsewhere('9', { alsoOn: others })]],
    ];
    const inYstad = job('1', { places: ['Ystad, Sweden'] });
    for (const [what, mine] of other) expect([what, ids([inYstad], mine)]).toEqual([what, []]);
    const two = [job('1', { places: ['Ystad'] }), job('2', { places: ['Ystad'] })];
    expect(ids(two, [elsewhere('9')])).toEqual([]);
    // With no company, there's nothing to know it by.
    const nameless = { ...NORTHWIND, company: '' };
    expect(ids([job('1')], [elsewhere('9', { company: '' })], nameless)).toEqual([]);
  });
});
