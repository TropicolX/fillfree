import type { Listed } from '../../src/boards/listed';
import type { Asked } from './ask';
import { bamboohr } from './bamboohr';
import { jazzhr } from './jazzhr';

/*
 * The systems employers keep their jobs on that aren't boards the extension reads for itself
 * (`src/boards/lookup.ts`): each employer has a careers site there, on a host of its own. The files
 * have their jobs as they have those on any careers site, by where each one's page is.
 */

/** A job as an employer's list has it. */
export interface InList {
  /** Where its page is on its employer's site: "careers/65". */
  page: string;
  /** What the list says of it. Its posting is read again once that's something else. */
  said: string;
}

/** A job as its posting has it, and what its employer is called there, where it says. */
export interface Posted {
  listed: Omit<Listed, 'job'>;
  company?: string | undefined;
}

/** How a job's posting on a system is asked for, by its employer's host there and its page. */
interface Postings {
  /** The domain its employers' hosts are on. */
  domain: string;
  postingAt: (host: string, page: string) => string;
  /** What that gives: data as a list is, or a page. */
  postingIs: Extract<Asked, 'list' | 'page'>;
  /** A job from its posting: nothing where it isn't open, or can't be read. */
  readPosting: (data: unknown) => Posted | undefined;
}

/** A system where each employer has a list of its own jobs, by its host. */
export interface ListingEach extends Postings {
  listAt: (host: string) => string;
  /** The jobs in an employer's list: nothing where it's in a shape that isn't known. */
  readList: (data: unknown) => InList[] | undefined;
  /** Where it says what an employer is called, and that. */
  nameAt: (host: string) => string;
  readName: (data: unknown) => string | undefined;
}

/** One that lists every employer's jobs together, in a few files. */
export interface ListingAll extends Postings {
  lists: readonly string[];
  /** The jobs in one of those, by their employers' hosts: nothing where it isn't such a file. */
  readLists: (file: string) => Map<string, InList[]> | undefined;
}

export type System = ListingEach | ListingAll;
export const listsAll = (system: System): system is ListingAll => 'lists' in system;

export const SYSTEMS: readonly System[] = [bamboohr, jazzhr];

/** The system a host is on. */
export const systemOf = (host: string): System | undefined =>
  SYSTEMS.find(({ domain }) => host.endsWith(`.${domain}`));
