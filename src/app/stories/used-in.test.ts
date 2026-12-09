import { describe, expect, it } from 'vitest';
import { Job } from '../../jobs/job';
import { ApplicationRecord } from '../../tracker/record';
import { usedIn, usedOn, type Applications } from './used-in';

/* Where a made-up deck officer's story was used, from the tracker's records of their applications. */

const record = (id: string, over: Partial<ApplicationRecord>) =>
  ApplicationRecord.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    address: `https://jobs.example.com/apply/${id}`,
    title: '',
    by: 'panel',
    ...over,
  });

const job = (id: string, title: string, company: string) =>
  Job.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    source: 'example',
    sourceId: id,
    title,
    company,
    listing: `https://jobs.example.com/${id}`,
  });

function applications(
  tracked: readonly ApplicationRecord[],
  jobs: readonly Job[] = [],
): Applications {
  return {
    record: (id) => Promise.resolve(tracked.find((each) => each.id === id)),
    job: (id) => Promise.resolve(jobs.find((each) => each.id === id)),
  };
}

describe('where a story was used', () => {
  it('names each application by its job, else its page’s title, else its site, the latest first', async () => {
    const read = applications(
      [
        record('a1', { jobId: 'j1', title: 'Apply | Harbour Ferries careers' }),
        record('a2', { title: '  Second officer, Island Lines  ' }),
        record('a3', {}),
        record('a4', { jobId: 'j4' }),
      ],
      [job('j1', 'Deck officer', 'Harbour Ferries'), job('j4', 'Relief mate', ' ')],
    );
    expect(
      await usedIn(
        [
          { applicationId: 'a1', at: 30 },
          { applicationId: 'a3', at: 10 },
          { applicationId: 'a2', at: 40 },
          { applicationId: 'a4', at: 20 },
        ],
        read,
      ),
    ).toEqual([
      { id: 'a2', name: 'Second officer, Island Lines', at: 40 },
      { id: 'a1', name: 'Deck officer at Harbour Ferries', at: 30 },
      // A job with no company is named by its title alone.
      { id: 'a4', name: 'Relief mate', at: 20 },
      { id: 'a3', name: 'jobs.example.com', at: 10 },
    ]);
  });

  it('leaves out an application whose record is gone, and names one whose job is gone by its page', async () => {
    const read = applications([record('a1', { jobId: 'gone', title: 'Deck officer' })]);
    expect(
      await usedIn(
        [
          { applicationId: 'a1', at: 2 },
          { applicationId: 'a9', at: 1 },
        ],
        read,
      ),
    ).toEqual([{ id: 'a1', name: 'Deck officer', at: 2 }]);
    expect(await usedIn([], read)).toEqual([]);
  });

  it('says when, with the year only where it isn’t this one', () => {
    const now = new Date(2026, 11, 4, 12).getTime();
    expect(usedOn(new Date(2026, 2, 9, 8).getTime(), now, 'en-GB')).toBe('9 Mar');
    expect(usedOn(new Date(2025, 11, 30, 8).getTime(), now, 'en-GB')).toBe('30 Dec 2025');
  });
});
