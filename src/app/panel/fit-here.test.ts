import { describe, expect, it } from 'vitest';
import type { PostingPart } from '../../boards/description';
import type { JobFit } from '../../jobs/fit/fit';
import type { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import type { FitInUse } from '../feed/fit-scores';
import { fitHere, fitOfKept } from './fit-here';

/* The job's fit at an application's address, from made-up jobs and postings. */

const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
const PARTS: PostingPart[] = [{ headings: ['What you bring'], lines: ['Tidal modelling'] }];

/** A fit whose score says which title it was given: the words of the title, counted. */
const FIT: FitInUse = {
  of: (asks) => ({ score: asks.title.length, fits: [], gaps: [], words: [] }),
};

const JOB = {
  id: 'j1',
  title: 'Senior Harbour Pilot Trainee',
  company: 'Harbour Ferries',
  place: 'Ystad, Sweden',
} as Job;

function services({
  fit = FIT,
  jobId,
  kept,
  posting = { company: 'harbourline', parts: PARTS },
}: {
  /** Null where there's no profile to measure against. */
  fit?: FitInUse | null;
  jobId?: string;
  kept?: readonly PostingPart[];
  /** Null where the posting can't be read from its board. */
  posting?: { company: string; parts: readonly PostingPart[] } | null;
} = {}) {
  const read: string[] = [];
  const record = () => Promise.resolve(jobId === undefined ? undefined : { jobId });
  const keptJobs = {
    fitInUse: () => Promise.resolve(fit ?? undefined),
    jobAt: (id: string) => Promise.resolve(id === JOB.id ? JOB : undefined),
    keptAt: (id: string) =>
      Promise.resolve(
        kept === undefined ? undefined : ({ jobId: id, parts: kept } as unknown as KeptPosting),
      ),
  };
  return {
    read,
    fitOf: fitOfKept({
      ...keptJobs,
      recordOf: (id) => (id === 'a1' ? record() : Promise.resolve(undefined)),
    }),
    fitAt: fitHere({
      ...keptJobs,
      recordAt: record,
      postingFor: (address) => {
        read.push(address);
        return Promise.resolve(posting ?? undefined);
      },
      companyAt: () => Promise.resolve({ names: ['Harbour Line Ltd', 'harbourline'] }),
    }),
  };
}

/** The fit's score at the address, for a page called "Harbour Pilot". */
const scoreAt = async ({ fitAt }: ReturnType<typeof services>) =>
  (await fitAt(ADDRESS, 'Harbour Pilot'))?.score;

describe('the job’s fit at an application’s address', () => {
  it('is the feed job’s, from its kept posting, where the tracker ties the address to it', async () => {
    const tied = services({ jobId: 'j1', kept: PARTS });
    // The three main words of the feed job's title ("Senior" isn't one), not the page's two.
    expect(await scoreAt(tied)).toBe(3);
    expect(tied.read).toEqual([]);
  });

  it('is from the page’s title and the posting read from its board, where there’s no feed job', async () => {
    const alone = services();
    expect(await scoreAt(alone)).toBe(2);
    expect(alone.read).toEqual([ADDRESS]);
  });

  it('leaves the company and the board’s own words out of the page’s title', async () => {
    const { fitAt } = services();
    // "harbour" and "pilot" alone, each way a board writes its page's title.
    for (const title of [
      'Harbour Line - Harbour Pilot',
      'Harbour Pilot @ Harbour Line',
      'Job Application for Harbour Pilot at Harbour Line',
    ]) {
      expect((await fitAt(ADDRESS, title))?.score, title).toBe(2);
    }
    // The company first, by another name: its one word would be the title's.
    const form = 'https://harbourline.recruitee.com/o/harbour-pilot/c/new';
    expect((await fitAt(form, 'Nordhamn - Harbour Pilot - Bewerbung'))?.score).toBe(2);
  });

  it('reads the posting from its board where the feed job has none kept', async () => {
    const unkept = services({ jobId: 'j1', kept: [] });
    expect(await scoreAt(unkept)).toBe(3);
    expect(unkept.read).toEqual([ADDRESS]);
  });

  it('is the whole fit, with the profile’s name where the fit has one', async () => {
    const said: JobFit = {
      score: 82,
      fits: [{ kind: 'years', have: 8, asked: 5 }],
      gaps: [{ kind: 'degree', asked: 'master' }],
      words: ['tidal modelling'],
    };
    const one = services({ fit: { of: () => said } });
    expect(await one.fitAt(ADDRESS, 'Harbour Pilot')).toEqual(said);
    const many = services({ fit: { of: () => said, named: 'Pilotage roles' } });
    expect(await many.fitAt(ADDRESS, 'Harbour Pilot')).toEqual({
      ...said,
      named: 'Pilotage roles',
    });
  });

  it('is none with no profile to measure, or no posting', async () => {
    const none = services({ fit: null });
    expect(await none.fitAt(ADDRESS, 'Harbour Pilot')).toBeUndefined();
    expect(none.read).toEqual([]);
    expect(await services({ posting: null }).fitAt(ADDRESS, 'Harbour Pilot')).toBeUndefined();
    const titleOnly = services({ posting: { company: 'harbourline', parts: [] } });
    expect(await titleOnly.fitAt(ADDRESS, 'Harbour Pilot')).toBeUndefined();
  });
});

describe('the fit of a job kept already', () => {
  it('is worked out from the job and the posting kept for its application, and nothing read', async () => {
    const kept = services({ jobId: 'j1', kept: PARTS, fit: { ...FIT, named: 'Pilotage roles' } });
    expect(await kept.fitOf('a1')).toEqual({
      score: 3,
      fits: [],
      gaps: [],
      words: [],
      named: 'Pilotage roles',
    });
    expect(kept.read).toEqual([]);
  });

  it('is none with no posting kept, no job, no application by that ID, or no profile', async () => {
    const unkept = services({ jobId: 'j1', kept: [] });
    expect(await unkept.fitOf('a1')).toBeUndefined();
    expect(unkept.read).toEqual([]);
    expect(await services({ kept: PARTS }).fitOf('a1')).toBeUndefined();
    expect(await services({ jobId: 'gone', kept: PARTS }).fitOf('a1')).toBeUndefined();
    expect(await services({ jobId: 'j1', kept: PARTS }).fitOf('a2')).toBeUndefined();
    expect(await services({ jobId: 'j1', kept: PARTS, fit: null }).fitOf('a1')).toBeUndefined();
  });
});
