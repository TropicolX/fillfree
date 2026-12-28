import { describe, expect, it } from 'vitest';
import { titleWords, type PostingAsks, type Term } from '../jobs/fit/asks';
import { fitter } from '../jobs/fit/fit';
import { scorer } from '../jobs/fit/score';
import { Profile } from '../profiles/profile';
import type { EmployerJobs } from './job';
import { keptOf } from './job-asks';
import { tableOf } from './table';
import { tableFits, withTitles } from './table-fit';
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
  const plain = { job: 'posting', title, places: [], countries: [], regions: [], remote: false };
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
    const table = withTitles(tableOf(held));
    const [its, fit] = [scorer(PILOT), fitter(PILOT)];
    if (its === undefined || fit === undefined) throw new Error('A pilot has a headline');
    const earned = new Uint32Array(asked.length);
    for (const pack of wordPacksOf(held, 4)) addEarned(pack, its.words, earned);

    const fits = [...tableFits(table, its, earned)];
    expect(fits).toEqual(asked.map(({ asks }) => ((asks && fit(asks)?.score) ?? -1) + 1));
    // One more than its score, and 0 where the posting wasn't read or says too little.
    expect(fits).toEqual([101, 44, 0, 68, 1, 0, 1]);
  });

  it('goes by everything a job asks, whatever others ask the same of', () => {
    // One of theirs in part, one that says only a level, and theirs.
    const TITLES = ['Harbour Cook', 'Senior', 'Harbour Pilot'];
    const LANGUAGES = [[], ['Norwegian'], ['Danish', 'Norwegian']];
    const DEGREES = [undefined, 'associate', 'bachelor', 'master', 'doctorate'] as const;
    const needs = [undefined, 0, 1, 2, 30].flatMap((years) =>
      DEGREES.flatMap((degree) =>
        LANGUAGES.map((languages) => ({
          ...{ terms: [term('tide'), term('winch')], languages },
          ...(years !== undefined && { years }),
          ...(degree !== undefined && { degree }),
        })),
      ),
    );
    const asked = TITLES.flatMap((title) => needs.map((its) => jobOf(title, its)));
    const skilled = {
      ...PILOT,
      profile: Profile.parse({
        ...PILOT.profile,
        experience: [
          { id: 'r', title: 'Pilot', company: 'Kelpline', start: '2025-03', end: '2026-08' },
        ],
        education: [
          { id: 'e', institution: 'Example Maritime Academy', degree: 'Bachelor of Science' },
        ],
        languages: [{ id: 'l', name: 'Norwegian' }],
      }),
    };
    const held = [{ employer: NORTHWIND, jobs: asked.map(({ job }) => job) }];
    const [its, fit] = [scorer(skilled), fitter(skilled)];
    if (its === undefined || fit === undefined) throw new Error('A pilot has a headline');
    const earned = new Uint32Array(asked.length);
    for (const pack of wordPacksOf(held, 1)) addEarned(pack, its.words, earned);
    const wanted = asked.map(({ asks }) => ((asks && fit(asks)?.score) ?? -1) + 1);
    expect([...tableFits(withTitles(tableOf(held)), its, earned)]).toEqual(wanted);
    expect(new Set(wanted).size).toBeGreaterThan(5);
  });
});
