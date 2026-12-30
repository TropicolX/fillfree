import { postingOnPage } from '../page/posting/posting-on-page';
import type { Markup } from './description';
import { askPage, POSTING_WAIT } from './lookup';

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

/**
 * The posting of the job with a title, from its page on its employer's own site: nothing where the
 * page can't be had, or none can be read there.
 */
export async function careersMarkup(
  { listing, title }: { listing: string; title: string },
  send: typeof fetch,
): Promise<Markup[] | undefined> {
  const answer = await askPage(listing, send, POSTING_WAIT);
  if (answer === undefined) return undefined;
  const page = new DOMParser().parseFromString(answer, 'text/html');
  const markup = postingOnPage(page, title);
  return markup === undefined ? undefined : [{ markup }];
}
