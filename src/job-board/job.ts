import { z } from 'zod';
import { Employer } from '../feed/employer-board';
import type { Facts } from '../jobs/facts';
import type { PostingAsks } from '../jobs/fit/asks';
import type { Support } from '../jobs/support';
import type { JobAsks } from './job-asks';

/*
 * A job on the job board (SPEC 4.3b): from employers' own boards and careers sites, from Himalayas,
 * Work at a Startup and the New Grad list, collected by `scripts/job-board` and put in files the extension
 * downloads, or from Startup Jobs, which each browser reads for itself.
 */

/** A part of the world a job can be done from, where its employer names no country. */
export type Region = 'EU' | 'europe' | 'emea' | 'apac' | 'latam' | 'africa' | 'anywhere';

export interface Where {
  /** The countries' codes, in the order they're named. */
  countries: string[];
  regions: Region[];
  /** Whether it can be done from home. */
  remote: boolean;
}

/** The countries that publish who's licensed to sponsor a visa, and whose registers are read. */
export const REGISTERS = ['GB', 'NL'] as const;

/** An employer's own entry on each register it's on, by its country's code. */
export type Licences = Partial<Record<(typeof REGISTERS)[number], string>>;

/** What the board says of a job that other sources don’t: where it can be done, and moving there. */
export interface BoardFacts extends Where, Support {}

/** A job there. Its page is its board's, by the names it and its employer go by there. */
export interface BoardJob extends Facts, BoardFacts {
  /** The board's own name for it. */
  job: string;
  title: string;
  /**
   * When it was first read from its board. The files with it are written later, so it's new to
   * whoever last had an index from before then, however long ago it was posted.
   */
  foundAt?: number;
  /** Each place it's posted at, in its employer's words. */
  places: readonly string[];
  /**
   * What its posting asks, where it says anything that can be read. One read before December 2026
   * ended has its phrases too, until it's read again (`sharesOf`).
   */
  asks?: JobAsks | PostingAsks;
  /** The other boards that have it too, for a job on its employer's own that's on a list as well. */
  also?: readonly AlsoThere[];
}

/** An employer as the board's files have it: on a board of its own, or one it shares. */
export const BoardEmployer = Employer.extend({
  board: z.enum([
    ...Employer.shape.board.options,
    'himalayas',
    'new-grad',
    'startup-jobs',
    'work-at-a-startup',
    // On its own careers site, by the site's name: "careers.northwind.example".
    'careers',
  ]),
});
export type BoardEmployer = z.infer<typeof BoardEmployer> & { licensed?: Licences | undefined };

/** Where a job is on another board: which, and the names its employer and it go by there. */
export interface AlsoThere extends Pick<BoardEmployer, 'board' | 'name'> {
  job: string;
}

/** An employer, and the jobs its board has. */
export interface EmployerJobs {
  employer: BoardEmployer;
  jobs: readonly BoardJob[];
}
