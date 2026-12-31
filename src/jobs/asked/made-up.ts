import type { ListedJob } from '../../job-board/listed';
import { Job } from '../job';
import { type Towns, townsOf, townsOfEach } from './towns';

/* Made-up jobs for the tests of what a sentence asks for. */

let made = 0;

/** A job in each place. */
export const jobsIn = (...places: string[]): Job[] =>
  places.map((place) => {
    made += 1;
    return Job.parse({
      id: `m${String(made)}`,
      createdAt: 1,
      updatedAt: 1,
      source: 'greenhouse',
      sourceId: `northwind/${String(made)}`,
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      place,
      listing: `https://job-boards.greenhouse.io/northwind/jobs/${String(made)}`,
    });
  });

/** The same, as the board has them: with the country each is in. */
export const jobsInOne = (country: string, ...places: string[]): ListedJob[] =>
  jobsIn(...places).map((job) => ({
    ...job,
    said: { countries: [country], regions: [], remote: false },
  }));

/** The towns that jobs are in. */
export const townsAmong = (jobs: readonly ListedJob[]): Towns => townsOf([townsOfEach(jobs)]);
