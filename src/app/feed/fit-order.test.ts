import { describe, expect, it } from 'vitest';
import { byFit } from './fit-order';
import type { Job } from '../../jobs/job';

/** Stand-in jobs, newest first, as the list is read: only their ids matter here. */
const jobs = (...ids: string[]) => ids.map((id) => ({ id }) as Job);

const ids = (list: readonly Job[]) => list.map(({ id }) => id);

describe('the best-fit order', () => {
  it('puts the highest score first', () => {
    const scores = new Map([
      ['j1', 40],
      ['j2', 91],
      ['j3', 72],
    ]);

    expect(ids(byFit(jobs('j1', 'j2', 'j3'), (id) => scores.get(id)))).toEqual(['j2', 'j3', 'j1']);
  });

  it('keeps jobs with equal scores newest first, as read', () => {
    const scores = new Map([
      ['j1', 64],
      ['j2', 80],
      ['j3', 64],
      ['j4', 64],
    ]);

    expect(ids(byFit(jobs('j1', 'j2', 'j3', 'j4'), (id) => scores.get(id)))).toEqual([
      'j2',
      'j1',
      'j3',
      'j4',
    ]);
  });

  it('puts jobs with no score last, newest first, even under a score of 0', () => {
    const scores = new Map([
      ['j2', 0],
      ['j4', 12],
    ]);

    expect(ids(byFit(jobs('j1', 'j2', 'j3', 'j4'), (id) => scores.get(id)))).toEqual([
      'j4',
      'j2',
      'j1',
      'j3',
    ]);
  });

  it('leaves the jobs it was given as they were', () => {
    const given = jobs('j1', 'j2');

    byFit(given, (id) => (id === 'j2' ? 90 : 10));

    expect(ids(given)).toEqual(['j1', 'j2']);
  });
});
