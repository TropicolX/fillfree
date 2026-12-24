import { describe, expect, it } from 'vitest';
import { MOST_NEW, MOST_SCORED, newJobsOf, notApplied, type NewJob } from './new-jobs';

/* The new jobs the side panel shows away from a job, from made-up jobs. */

const job = (id: string, title: string): NewJob => ({
  id,
  title,
  company: 'Island Lines',
  place: 'Ystad, Sweden',
});

const KEPT = [
  job('j5', 'Dock Scheduler'),
  job('j4', 'Fleet Planner'),
  job('j3', 'Route Analyst'),
  job('j2', 'Deck Officer'),
  job('j1', 'Port Clerk'),
];

describe('the new jobs in the panel', () => {
  it('shows the three last kept where there’s no fit to go by, and how many more there are', () => {
    expect(newJobsOf(KEPT)).toEqual({ jobs: KEPT.slice(0, MOST_NEW), more: 2 });
  });

  it('shows the three best fits, the newer of two alike, one with no fit after them', () => {
    const scores: Record<string, number> = { j4: 40, j3: 82, j2: 82, j1: 35 };
    const titles = (jobs: readonly NewJob[]) =>
      newJobsOf(jobs, (id) => scores[id])?.jobs.map(({ title }) => title);
    expect(titles(KEPT)).toEqual(['Route Analyst', 'Deck Officer', 'Fleet Planner']);
    expect(titles(KEPT.slice(0, 3))).toEqual(['Route Analyst', 'Fleet Planner', 'Dock Scheduler']);
  });

  it('looks for the best fits among the newest alone, and counts them all', () => {
    const many = Array.from({ length: MOST_SCORED + 20 }, (_, at) =>
      job(`n${String(at)}`, 'Clerk'),
    );
    // One past the newest is the best of all, and its fit was never worked out.
    const best = (id: string) => (id === `n${String(MOST_SCORED)}` ? 99 : 10);
    expect(newJobsOf(many, best)).toEqual({
      jobs: many.slice(0, MOST_NEW),
      more: MOST_SCORED + 20 - MOST_NEW,
    });
  });

  it('leaves out a job already in the applications, at any stage, saved too', () => {
    expect(notApplied(KEPT, [{ jobId: 'j4' }, { jobId: 'j2' }, { jobId: undefined }])).toEqual([
      KEPT[0],
      KEPT[2],
      KEPT[4],
    ]);
  });

  it('shows nothing where none is left', () => {
    expect(newJobsOf([])).toBeUndefined();
  });
});
