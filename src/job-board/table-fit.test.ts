import { describe, expect, it } from 'vitest';
import { titleWords, type PostingAsks, type Term } from '../jobs/fit/asks';
import { fitter } from '../jobs/fit/fit';
import { scorer } from '../jobs/fit/score';
import { Profile } from '../profiles/profile';
import type { EmployerJobs } from './job';
import { keptOf } from './job-asks';
import { openTable, tableOf } from './table';
import { tableFits } from './table-fit';
import { addEarned, wordPacksOf } from './word-index';

const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const PILOT = {
  profile: Profile.parse({
    ...{ id: 'p', createdAt: 0, updatedAt: 0, name: 'Harbours', headline: 'Harbour Pilot' },
    skills: [{ id: 's', name: 'Tide tables' }],
  }),
  now: new Date('2027-03-01'),
};
const term = (key: string): Term => ({ key, shown: key, weight: 2, asked: true });
/** A job, with all that its posting asks beside it. */
const jobOf = (title: string, some?: Partial<PostingAsks>) => {
  const asks = some && { title: titleWords(title), terms: [], languages: [], ...some };
  const plain = { job: title, title, places: [], countries: [], regions: [], remote: false };
  return { asks, job: { ...plain, ...(asks && { asks: keptOf(asks) }) } };
};

describe('the fit of a table’s jobs', () => {
  it('is each job’s own fit, worked out from the table and the index of words', () => {
    const asked = [
      jobOf('Harbour Pilot', { terms: [term('tide table')] }),
      jobOf('Harbour Pilot', { terms: [term('tide table')], languages: ['Swedish'] }),
      jobOf('Pilot'),
      jobOf('Harbour Pilot', { terms: [term('tide'), term('mooring')], years: 3 }),
      jobOf('Deckhand', { terms: [term('mooring line')], degree: 'bachelor' }),
      // Neither a title nor a word to go by.
      jobOf('Senior', { years: 3 }),
      jobOf('Cook', { languages: ['English'] }),
    ];
    const held: EmployerJobs[] = [
      { employer: NORTHWIND, jobs: asked.slice(0, 3).map(({ job }) => job) },
      { employer: { ...NORTHWIND, name: 'harbour' }, jobs: asked.slice(3).map(({ job }) => job) },
    ];
    const table = openTable(tableOf(held));
    const [its, fit] = [scorer(PILOT), fitter(PILOT)];
    if (its === undefined || fit === undefined) throw new Error('A pilot has a headline');
    const earned = new Uint32Array(table.length);
    for (const pack of wordPacksOf(held, 4)) addEarned(pack, its.words, earned);

    const fits = [...tableFits(table, its, earned)];
    expect(fits).toEqual(asked.map(({ asks }) => ((asks && fit(asks)?.score) ?? -1) + 1));
    // One more than its score, and 0 where the posting wasn't read or says too little.
    expect(fits).toEqual([101, 44, 0, 68, 1, 0, 1]);
  });
});
