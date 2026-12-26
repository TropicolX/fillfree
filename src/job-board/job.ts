import type { Employer } from '../feed/employer-board';
import type { Facts } from '../jobs/facts';
import type { PostingAsks } from '../jobs/fit/asks';
import type { Support } from '../jobs/support';

/*
 * A job on the job board (SPEC 4.3b): software jobs from employers' own boards, collected
 * by `scripts/job-board` and put in files the extension downloads.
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

/** A software job. Its page is its employer's board's, by the names both go by there. */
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
  /** What its posting asks, where it says anything that can be read. */
  asks?: PostingAsks;
}

/** An employer as the board's files have it. */
export interface BoardEmployer extends Employer {
  licensed?: Licences | undefined;
}

/** An employer, and the jobs its board has. */
export interface EmployerJobs {
  employer: BoardEmployer;
  jobs: readonly BoardJob[];
}
