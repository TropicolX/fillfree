import { describe, expect, it } from 'vitest';
import { Job } from '../../jobs/job';
import { atCompanyOf } from './at-company';

/** A made-up job at a company, first kept at `at`. */
const job = (id: string, at: number, company: string): Job =>
  Job.parse({
    id,
    createdAt: at,
    updatedAt: at,
    source: 'lever',
    sourceId: id,
    title: `Deckhand ${id}`,
    company,
    listing: `https://jobs.lever.co/island/${id}`,
  });

const ids = (jobs: readonly Job[]) => jobs.map(({ id }) => id);

describe('a job’s company’s other jobs in the feed', () => {
  it('finds them, newest first, and leaves out the job itself and other companies', () => {
    const feed = [
      job('a', 1, 'Island Lines'),
      job('b', 3, 'Island Lines'),
      job('c', 2, 'Northwind Freight'),
      job('d', 4, 'Island Lines'),
    ];
    expect(ids(atCompanyOf(feed, 'a'))).toEqual(['d', 'b']);
    expect(ids(atCompanyOf(feed, 'c'))).toEqual([]);
  });

  it('matches a name with other spaces round it or in another case', () => {
    const feed = [job('a', 1, 'Island Lines'), job('b', 2, '  island lines ')];
    expect(ids(atCompanyOf(feed, 'a'))).toEqual(['b']);
  });

  it('finds none where the job names no company, or isn’t in the feed', () => {
    const feed = [job('a', 1, ''), job('b', 2, '  '), job('c', 3, ''), job('d', 4, 'Island Lines')];
    expect(ids(atCompanyOf(feed, 'a'))).toEqual([]);
    expect(ids(atCompanyOf(feed, 'b'))).toEqual([]);
    expect(ids(atCompanyOf(feed, 'gone'))).toEqual([]);
  });
});
