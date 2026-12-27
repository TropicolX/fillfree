import { describe, expect, it } from 'vitest';
import { employerBoard } from '../feed/employer-board';
import { Job, type JobInput } from '../jobs/job';
import { asksOf } from '../jobs/fit/asks';
import { packed } from './file';
import type { BoardEmployer, BoardJob } from './job';
import { isOnBoard, listedOnBoard, newestFirst } from './listed';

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
const fileOf = (jobs: BoardJob[], employer: BoardEmployer = NORTHWIND) =>
  packed([{ employer, jobs }]);
const kept = (id: string, ...listed: string[]) =>
  ({ id, createdAt: 0, match: '', listed }) as unknown as Job;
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
    const file = fileOf([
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
    const { jobs } = listedOnBoard([file], []);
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

  it('say whose employer is licensed to sponsor, a kept one’s too', () => {
    const licensed = { GB: 'Northwind Freight UK Ltd' };
    const inUk = [job('1', { countries: ['GB'] }), job('2', { countries: ['GB'] }), job('3')];
    const { jobs, kept: mine } = listedOnBoard(
      [fileOf(inUk, { ...NORTHWIND, licensed })],
      [kept('mine', 'ashby|northwind/2')],
    );
    expect(jobs.map(({ said }) => said.licensed)).toEqual([licensed, undefined]);
    expect(mine.map(({ said }) => said?.licensed)).toEqual([licensed]);
  });

  it('are each there once: not again from another country’s file, nor where it’s kept already', () => {
    const { jobs } = listedOnBoard(
      [fileOf([job('1'), job('2')]), fileOf([job('2'), job('3')])],
      [kept('mine', 'remote-ok|7', 'ashby|northwind/3')],
    );
    expect(jobs.map(({ sourceId }) => sourceId)).toEqual(['northwind/1', 'northwind/2']);
  });

  it('say what they do of one kept already too, by any name it’s kept by', () => {
    const file = fileOf([
      job('1', { countries: ['SE'], visa: 'no' }),
      job('2', { countries: ['NO'], relocation: true }),
    ]);
    const mine = kept('mine', 'remote-ok|7', 'ashby|northwind/2');
    const other = kept('other', 'remote-ok|8');
    const listed = listedOnBoard([file, file], [mine, other]);
    expect(listed.kept).toEqual([
      { ...mine, said: { countries: ['NO'], regions: [], remote: false, relocation: true } },
      other,
    ]);
    expect(listed.kept.some(isOnBoard)).toBe(false);
  });

  it('go by the names the feed gives a job from the same board', async () => {
    const employer = {
      board: 'lever' as const,
      name: 'harbour',
      company: 'Harbour',
      eu: true as const,
    };
    const [board] = listedOnBoard([fileOf([job('a-1')], employer)], []).jobs;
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
    expect(listedOnBoard([fileOf([job('4k2')], employer)], []).jobs).toMatchObject([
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
    expect(listedOnBoard([fileOf([job(one)], employer)], []).jobs).toMatchObject([
      {
        id: `board|careers|careers.harbour.example/${one}`,
        source: 'careers',
        listing: `https://careers.harbour.example/${one}`,
      },
    ]);
  });

  it('have their page on Himalayas where they’re from there, by its own link', () => {
    const employer = { board: 'himalayas' as const, name: 'harbour', company: 'Harbour' };
    expect(listedOnBoard([fileOf([job('route-engineer')], employer)], []).jobs).toMatchObject([
      {
        id: 'board|himalayas|harbour/route-engineer',
        source: 'himalayas',
        listing: 'https://himalayas.app/companies/harbour/jobs/route-engineer?utm_source=api',
      },
    ]);
  });

  it('link to Startup Jobs by the address it gave, and go by the number in it', () => {
    const employer = { board: 'startup-jobs' as const, name: 'harbour', company: 'Harbour' };
    const at = 'route-engineer-harbour-71?utm_source=mine';
    expect(listedOnBoard([fileOf([job(at)], employer)], []).jobs).toMatchObject([
      {
        id: 'board|startup-jobs|71',
        source: 'startup-jobs',
        sourceId: '71',
        listing: 'https://startup.jobs/route-engineer-harbour-71?utm_source=mine',
      },
    ]);
  });

  it('say what each asks, from the file it’s in', () => {
    const asks = (shown: string) => ({
      title: ['software', 'engineer'],
      terms: [{ key: shown.toLowerCase(), shown, weight: 2, asked: true }],
      languages: [],
    });
    const { asks: asksOf } = listedOnBoard(
      [
        fileOf([job('1', { asks: asks('Sonar') }), job('2')]),
        fileOf([job('3'), job('4', { asks: asks('Tides') })]),
      ],
      // One kept already is still asked about, by its ID on the board.
      [kept('board|ashby|northwind/4', 'ashby|northwind/4')],
    );
    const shown = (id: string) =>
      asksOf({ listed: [`ashby|northwind/${id}`] })?.terms.map((t) => t.shown);
    expect([shown('1'), shown('2'), shown('4')]).toEqual([['Sonar'], undefined, ['Tides']]);
    expect(asksOf({ listed: ['remote-ok|9'] })).toBeUndefined();
    // By whichever listing says: the New Grad list's, say, says nothing.
    const both = asksOf({ listed: ['ashby|northwind/2', 'remote-ok|9', 'ashby|northwind/4'] });
    expect(both?.terms.map((t) => t.shown)).toEqual(['Tides']);
  });

  it('leave out one kept from the board that isn’t on it now, once every file is here to say', () => {
    const open = kept('board|ashby|northwind/1', 'ashby|northwind/1');
    const moved = kept('board|ashby|northwind/8', 'ashby|northwind/8', 'ashby|northwind/2');
    const gone = kept('board|ashby|northwind/9', 'ashby|northwind/9');
    const mine = kept('mine', 'ashby|northwind/7');
    const all = [open, moved, gone, mine];
    const file = fileOf([job('1'), job('2')]);
    const { jobs, kept: listed, unlisted } = listedOnBoard([file], all);
    expect([...unlisted]).toEqual([gone]);
    expect(listed.map(({ id }) => id)).toEqual([open.id, moved.id, mine.id]);
    expect(jobs).toEqual([]);

    // Where a file hasn't come, it could be in that one.
    const waiting = listedOnBoard([undefined, fileOf([job('2'), job('3')])], all);
    expect([...waiting.unlisted]).toEqual([]);
    expect(waiting.jobs.map(({ sourceId }) => sourceId)).toEqual(['northwind/3']);
    // With no place chosen, none from the board is listed.
    expect([...listedOnBoard([], all).unlisted]).toEqual([open, moved, gone]);
  });

  it('leave out the ones only in places left out of everywhere, kept or not', () => {
    const file = fileOf([
      job('1', { countries: ['DE'] }),
      job('2', { countries: ['DE', 'SE'] }),
      job('3', { countries: ['SE'] }),
      job('4', { countries: ['DE'] }),
    ]);
    const opened = kept('board|ashby|northwind/4', 'ashby|northwind/4');
    const { jobs, unlisted, asks } = listedOnBoard([file], [opened], new Set(['DE']));
    expect(jobs.map(({ sourceId }) => sourceId)).toEqual(['northwind/2', 'northwind/3']);
    expect([...unlisted]).toEqual([opened]);
    expect(asks({ listed: ['ashby|northwind/1'] })).toBeUndefined();
  });

  it('are told from the ones they’ve kept from another source', () => {
    const file = fileOf([
      job('1', { places: ['Ystad, Sweden'] }),
      job('2', { title: 'Data Engineer', places: ['Ystad, Sweden'] }),
    ]);
    const mine = elsewhere('9');
    const { jobs, elsewhere: known, kept: listed } = listedOnBoard([file], [mine]);
    expect(jobs.map(({ sourceId }) => sourceId)).toEqual(['northwind/2']);
    expect(known.map(({ sourceId }) => sourceId)).toEqual(['northwind/1']);
    expect(listed).toEqual([mine]);
    // One in a file that hasn't come could be the same as well.
    expect(listedOnBoard([file, undefined], [mine])).toMatchObject({
      elsewhere: [],
      jobs: [{ sourceId: 'northwind/1' }, { sourceId: 'northwind/2' }],
    });
  });

  it('are apart from one they’ve kept where the two can’t be one, or there are two it could be', () => {
    const file = fileOf([job('1', { places: ['Ystad, Sweden'] })]);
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
    for (const [what, mine] of other) {
      const { jobs, elsewhere: known } = listedOnBoard([file], mine);
      expect([what, jobs.length, known.length]).toEqual([what, 1, 0]);
    }
    const two = fileOf([job('1', { places: ['Ystad'] }), job('2', { places: ['Ystad'] })]);
    expect(listedOnBoard([two], [elsewhere('9')]).jobs).toHaveLength(2);
    // With no company, there's nothing to know it by.
    const nameless = fileOf([job('1')], { ...NORTHWIND, company: '' });
    expect(listedOnBoard([nameless], [elsewhere('9', { company: '' })]).jobs).toHaveLength(1);
  });

  it('are told from the ones kept', () => {
    const [board] = listedOnBoard([fileOf([job('1')])], []).jobs;
    expect(board && isOnBoard(board)).toBe(true);
    expect(isOnBoard(kept('mine'))).toBe(false);
  });

  it('come with the newest first', () => {
    const { jobs } = listedOnBoard(
      [fileOf([job('1', { postedAt: HOUR }), job('2', { postedAt: 3 * HOUR })])],
      [],
    );
    const mine = { ...kept('mine'), createdAt: 2 * HOUR };
    expect(newestFirst([mine, ...jobs]).map(({ id }) => id)).toEqual([
      'board|ashby|northwind/2',
      'mine',
      'board|ashby|northwind/1',
    ]);
  });
});
