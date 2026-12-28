import type { Listed } from '../../src/boards/listed';
import { bamboohr } from './bamboohr';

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

/** A system, and how an employer's jobs on it are asked for, by its site's host. */
export interface System {
  /** The domain its employers' hosts are on. */
  domain: string;
  listAt: (host: string) => string;
  /** The jobs in an employer's list: nothing where it's in a shape that isn't known. */
  readList: (data: unknown) => InList[] | undefined;
  postingAt: (host: string, page: string) => string;
  /** A job from its posting: nothing where it isn't open, or can't be read. */
  readPosting: (data: unknown) => Omit<Listed, 'job'> | undefined;
  /** Where it says what an employer is called, and that. */
  nameAt: (host: string) => string;
  readName: (data: unknown) => string | undefined;
}

export const SYSTEMS: readonly System[] = [bamboohr];

/** The system a host is on. */
export const systemOf = (host: string): System | undefined =>
  SYSTEMS.find(({ domain }) => host.endsWith(`.${domain}`));
