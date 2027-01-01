import { describe, expect, it } from 'vitest';
import { PLANNER } from '../letters/letter.fixture';
import { knownOf } from './known';

/* What an answer is written with from the profile in use (SPEC 4.14), a made-up planner's. */

describe('what’s known of the profile in use', () => {
  it('is its jobs, the names on it, and its resume in words', () => {
    const { jobs, named, resume } = knownOf(PLANNER);
    expect(jobs?.now).toHaveLength(1);
    expect(named).toContain('Northwind Freight');
    expect(resume).toContain('\nRoute Planner, Northwind Freight, Leeds, April 2021 to now\n');
  });

  it('is nothing where there’s no profile', () => {
    expect(knownOf(undefined)).toEqual({});
  });
});
