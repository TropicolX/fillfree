import { describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import { applyingTo, theirsIn, workedAt } from './applying';

/** A made-up job's company, by its ID. */
const JOBS: Readonly<Record<string, string>> = {
  'job-1': 'Coastal Crossings',
  'job-2': '',
  'job-3': 'Harbour Ferries Ltd',
};
const companyOf = (jobId: string) => JOBS[jobId];

describe('the companies they’re applying to', () => {
  it('are each application’s job’s company, else the employer its address names', () => {
    expect(
      applyingTo(
        [
          { jobId: 'job-1', address: 'https://job-boards.greenhouse.io/coastal/jobs/1' },
          // A job whose listing names no company, and one fillfree doesn't know.
          { jobId: 'job-2', address: 'https://jobs.lever.co/night-ferries/abc/apply' },
          { jobId: 'job-9', address: 'https://jobs.ashbyhq.com/pier-cafe/def/application' },
          { address: 'https://example.com/careers/deckhand' },
        ],
        companyOf,
      ),
    ).toEqual(['Coastal Crossings', 'night-ferries', 'pier-cafe']);
  });

  it('are each company once, however its applications name it', () => {
    expect(
      applyingTo(
        [
          { jobId: 'job-3', address: 'https://jobs.lever.co/harbour-ferries/a/apply' },
          { address: 'https://jobs.lever.co/harbour-ferries/b/apply' },
        ],
        companyOf,
      ),
    ).toEqual(['Harbour Ferries Ltd']);
  });

  it('are the company an application was given where neither its job nor its page names one', () => {
    expect(
      applyingTo(
        [
          // Added by hand: with no page, and with a page that isn't a board's.
          { company: 'Brightwater Ports' },
          { company: ' Island Lines ', address: 'https://example.com/careers/purser' },
          // A board's page names its employer first.
          { company: 'Northwind', address: 'https://jobs.lever.co/northwind-freight/a/apply' },
          { company: ' ' },
        ],
        companyOf,
      ),
    ).toEqual(['Brightwater Ports', 'Island Lines', 'northwind-freight']);
  });
});

describe('the companies they’ve worked at', () => {
  const story = (id: string, where: BankEntry['where']) =>
    BankEntry.parse({
      id,
      createdAt: 1,
      updatedAt: 1,
      shelf: 'stories',
      profileId: null,
      words: 'Swapped the ferry rota round.',
      where,
    });

  it('are every job on every profile of theirs, and every job a story happened at', () => {
    expect(
      workedAt(
        [
          { experience: [{ company: 'Harbour Ferries' }, { company: 'Pier Cafe' }] },
          { experience: [{ company: 'Harbour Ferries Ltd' }] },
        ] as never,
        [
          story('s1', { kind: 'job', name: 'Night Ferries' }),
          story('s2', { kind: 'volunteering', name: 'Coastal Crossings' }),
          story('s3', null),
        ],
      ),
    ).toEqual(['Harbour Ferries', 'Pier Cafe', 'Night Ferries']);
  });
});

describe('whose names count, read afresh', () => {
  const stores = (failing: readonly string[] = []) => {
    const read = <T>(name: string, value: T) =>
      failing.includes(name)
        ? Promise.reject(new Error(`${name} is shut`))
        : Promise.resolve(value);
    return {
      records: {
        list: () =>
          read('records', [
            { jobId: 'job-1', address: 'https://job-boards.greenhouse.io/coastal/jobs/1' },
            { jobId: 'job-9', address: 'https://jobs.lever.co/pier-cafe/abc/apply' },
            { company: 'Island Lines' },
          ]),
      },
      queue: {
        all: () => read('queue', [{ jobId: 'job-3', address: 'https://example.com/careers/3' }]),
      },
      jobs: {
        get: (id: string) =>
          failing.includes(id)
            ? Promise.reject(new Error('gone'))
            : Promise.resolve(JOBS[id] === undefined ? undefined : { company: JOBS[id] }),
      },
      profiles: {
        list: () => read('profiles', [{ experience: [{ company: 'Night Ferries' }] }] as never),
      },
      bank: {
        list: () =>
          read('bank', [
            BankEntry.parse({
              id: 's1',
              createdAt: 1,
              updatedAt: 1,
              shelf: 'stories',
              profileId: null,
              words: 'Ran the till through the summer rush.',
              where: { kind: 'job', name: 'Pier Cafe' },
            }),
          ]),
      },
    };
  };

  it('are the tracker’s and the queue’s companies, and every job of theirs', async () => {
    expect(await theirsIn(stores())).toEqual({
      applying: ['Coastal Crossings', 'pier-cafe', 'Island Lines', 'Harbour Ferries Ltd'],
      worked: ['Night Ferries', 'Pier Cafe'],
    });
  });

  it('leave out the application at this page, however it’s reached, as it’s the one the words are for', async () => {
    const here = 'https://jobs.lever.co/pier-cafe/abc/apply?utm_source=feed#top';
    expect(await theirsIn(stores(), here)).toMatchObject({
      applying: ['Coastal Crossings', 'Island Lines', 'Harbour Ferries Ltd'],
    });
    // An address that isn't a page's is left as it is.
    expect(await theirsIn(stores(), 'not a page')).toMatchObject({
      applying: ['Coastal Crossings', 'pier-cafe', 'Island Lines', 'Harbour Ferries Ltd'],
    });
  });

  it('leave out what can’t be read, and a job that can’t is known by its board', async () => {
    expect(await theirsIn(stores(['queue', 'profiles', 'job-1']))).toEqual({
      applying: ['coastal', 'pier-cafe', 'Island Lines'],
      worked: ['Pier Cafe'],
    });
    expect(await theirsIn(stores(['records', 'bank']))).toEqual({
      applying: ['Harbour Ferries Ltd'],
      worked: ['Night Ferries'],
    });
  });
});
