import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { jobsOf, timingOf, type Jobs } from './tense';
import { fromProfile } from './write';

/*
 * The tense a story is told in (SPEC 4.14: "tense comes from each entry's 'when' and from where
 * they work now"): a made-up deckhand's stories, and the jobs on their profile.
 */

const JOBS: Jobs = { now: ['Coastal Crossings'], left: ['Harbour Ferries'] };
const at = (name: string, kind: 'job' | 'project' = 'job') => ({ kind, name });
const ever = { start: '2021', end: null };
const once = { start: '2024-03', end: '2024-03' };

describe('the tense a story is told in', () => {
  it('is the past at a job they’ve left, whatever its dates say', () => {
    for (const when of [null, ever, once]) {
      expect(timingOf({ where: at('Harbour Ferries'), when }, JOBS)).toBe('left');
    }
  });

  it('is the present at the job they’re in, undated or not ended, and the past for a moment there', () => {
    expect(timingOf({ where: at('Coastal Crossings'), when: null }, JOBS)).toBe('their job now');
    expect(timingOf({ where: at('Coastal Crossings'), when: ever }, JOBS)).toBe('their job now');
    expect(timingOf({ where: at('Coastal Crossings'), when: once }, JOBS)).toBe('over');
  });

  it('knows the company in another case or spacing', () => {
    expect(timingOf({ where: at('coastal  crossings'), when: null }, JOBS)).toBe('their job now');
    expect(timingOf({ where: at(' HARBOUR FERRIES'), when: null }, JOBS)).toBe('left');
  });

  it('goes by the dates alone anywhere else, or where the profile doesn’t say', () => {
    for (const jobs of [JOBS, undefined]) {
      // A side project, and a job on no profile.
      for (const where of [at('A side project', 'project'), at('Pier Cafe'), null]) {
        expect(timingOf({ where, when: once }, jobs)).toBe('over');
        expect(timingOf({ where, when: ever }, jobs)).toBe('going on');
        expect(timingOf({ where, when: null }, jobs)).toBeUndefined();
      }
    }
    expect(timingOf({ where: at('Harbour Ferries'), when: null }, undefined)).toBeUndefined();
    expect(
      timingOf({ where: at('Harbour Ferries'), when: { start: null, end: '2022' } }, undefined),
    ).toBe('over');
  });
});

describe('the jobs on a profile', () => {
  const profile = (experience: object[]) =>
    Profile.parse({ id: 'p1', createdAt: 1, updatedAt: 1, name: 'Harbour work', experience });

  it('are those they’re in now, and those that ended: one they’re back at is now, one undated neither', () => {
    const jobs = jobsOf(
      profile([
        { id: 'j1', company: 'Coastal Crossings', title: 'Mate', current: true },
        { id: 'j2', company: 'Harbour Ferries', title: 'Deckhand', end: '2023' },
        { id: 'j3', company: 'Coastal Crossings', title: 'Deckhand', end: '2021' },
        // Undated, as an import leaves a job whose dates it can't read: not known to be left.
        { id: 'j4', company: 'Pier Cafe', title: 'Waiter' },
        { id: 'j5', company: 'Night Ferries', title: 'Deckhand', start: '2019' },
      ]),
    );
    expect(jobs).toEqual({ now: ['Coastal Crossings'], left: ['Harbour Ferries'] });
    expect(timingOf({ where: at('Pier Cafe'), when: null }, jobs)).toBeUndefined();
    expect(jobsOf(profile([]))).toEqual({ now: [], left: [] });
  });

  it('go on a request only where they’re known, with what the profile names', () => {
    const named = ['Harbour Ferries', 'Python'];
    expect(fromProfile({ jobs: JOBS, named })).toEqual({ jobs: JOBS, named });
    expect(fromProfile({})).toEqual({});
    expect(fromProfile(undefined)).toEqual({});
  });
});
