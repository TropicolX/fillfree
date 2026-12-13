import { phrase } from '../../jobs/person-page';

/*
 * Searches for the people who hire at an application's company (DESIGN 7, "Finding who's hiring"):
 * LinkedIn's people search, and LinkedIn's profiles through Google, for the person to open in a tab
 * of their own. Only the addresses: fillfree never reads what they show.
 */

/** Where each search opens. */
export interface PeopleSearches {
  linkedin: string;
  google: string;
}

/** The searches for the people who hire at `company`. */
export function peopleSearches(company: string): PeopleSearches {
  const linkedin = new URL('https://www.linkedin.com/search/results/people/');
  linkedin.searchParams.set('keywords', `${company.replace(/\s+/gu, ' ').trim()} recruiter`);
  const google = new URL('https://www.google.com/search');
  google.searchParams.set(
    'q',
    `site:linkedin.com/in ${phrase(company)} (recruiter OR "talent acquisition" OR "hiring manager")`,
  );
  return { linkedin: linkedin.href, google: google.href };
}
