import { employerBoard, type Employer } from './employer-board';
import { HACKER_NEWS_JOBS } from './hacker-news';
import { REMOTE_OK } from './remote-ok';
import type { Source } from './source';
import { WHO_IS_HIRING } from './who-is-hiring';

/*
 * The feed's sources (SPEC 4.3): the employers' own boards the person reads, then the sources
 * every person gets. Himalayas isn't among them: its jobs come with the job board's files.
 */

/** Every source the feed reads, for these employers. */
export function feedSources(employers: readonly Employer[]): Source[] {
  return [...employers.map(employerBoard), HACKER_NEWS_JOBS, WHO_IS_HIRING, REMOTE_OK];
}
