import { describe, expect, it } from 'vitest';
import { MOST_NEW, newJobsOf, type NewJob } from './new-jobs';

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
  it('shows the three last kept, and how many more there are', () => {
    expect(newJobsOf({ since: KEPT, any: true }, [])).toEqual({
      is: 'new',
      jobs: KEPT.slice(0, MOST_NEW),
      more: 2,
    });
  });

  it('leaves out a job already in the applications, at any stage, saved too', () => {
    const shown = newJobsOf({ since: KEPT, any: true }, [
      { jobId: 'j4' },
      { jobId: 'j2' },
      { jobId: undefined },
    ]);
    expect(shown).toEqual({
      is: 'new',
      jobs: [KEPT[0], KEPT[2], KEPT[4]],
      more: 0,
    });
  });

  it('shows nothing where every new one is in the applications, or none is new', () => {
    expect(newJobsOf({ since: KEPT.slice(0, 1), any: true }, [{ jobId: 'j5' }])).toBeUndefined();
    expect(newJobsOf({ since: [], any: true }, [])).toBeUndefined();
  });

  it('says there are none yet where no job is kept at all', () => {
    expect(newJobsOf({ since: [], any: false }, [])).toEqual({ is: 'none-yet' });
  });
});
