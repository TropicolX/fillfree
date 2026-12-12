import { describe, expect, it } from 'vitest';
import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import { rowsOf } from './job-rows';
import type { LetterForAJob } from './letters';
import type { ForAJob } from './tailorings';

/** A tailoring as the rows carry it: they read nothing in it. */
const KEPT = { jobId: 'job-1' } as unknown as KeptTailoring;

const resume = (jobId: string, at: number, kept?: KeptTailoring): ForAJob => ({
  jobId,
  title: 'Transport Planner',
  company: 'Practice Studio',
  at,
  ...(kept === undefined ? {} : { kept }),
});

const letter = (jobId: string, at: number): LetterForAJob => ({
  jobId,
  title: 'Transport Planner',
  company: 'Practice Studio',
  at,
});

describe('the rows of “For a job”', () => {
  it('lists each job once, with its resume and its letter', () => {
    expect(rowsOf([resume('job-1', 100, KEPT)], [letter('job-1', 50)])).toEqual([
      {
        jobId: 'job-1',
        title: 'Transport Planner',
        company: 'Practice Studio',
        at: 100,
        resume: { kept: KEPT },
        letter: true,
      },
    ]);
  });

  it('tells a resume changed since apart from none', () => {
    const [changed, unmade] = rowsOf([resume('job-1', 200)], [letter('job-2', 100)]);
    expect(changed).toMatchObject({ jobId: 'job-1', resume: {}, letter: false });
    expect(unmade).toMatchObject({ jobId: 'job-2', letter: true });
    expect(unmade).not.toHaveProperty('resume');
  });

  it('puts first the job whose resume or letter was made last', () => {
    const rows = rowsOf(
      [resume('job-1', 300), resume('job-2', 100), resume('job-3', 200)],
      [letter('job-2', 400), letter('job-4', 250)],
    );
    expect(rows.map(({ jobId, at }) => [jobId, at])).toEqual([
      ['job-2', 400],
      ['job-1', 300],
      ['job-4', 250],
      ['job-3', 200],
    ]);
  });

  it('is none where nothing is made for a job', () => {
    expect(rowsOf([], [])).toEqual([]);
  });
});
