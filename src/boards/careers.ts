/*
 * Employers' own careers sites: jobs from the pages each lists for search engines. A job there is a
 * page of the employer's, which has its posting, and its form or the way to one.
 */

/** What a job from one is kept as being from. */
export const CAREERS = 'careers';

/** A job's page, by its site and where it is on it: "careers.northwind.example", "jobs/1". */
export const careersPage = (site: string, page: string): string =>
  // Written so that no name could make it another site's.
  `https://${encodeURIComponent(site)}/${page}`;
