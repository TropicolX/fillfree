import { onItsBoard } from '../boards/lookup';
import { boardNamedFor, titlesAmong } from '../boards/names';
import { applicationOf, postingAt } from '../boards/posting';
import { Application, type Job, type Listing } from './job';

/**
 * The boards fillfree fills forms on, by the hosts their postings are on (SPEC 2.7), where a
 * posting found there can be confirmed on its board (`recognisedPage`): Lever's EU host is, and
 * Greenhouse's EU boards, not measured, aren't asked.
 */
const BOARD_HOSTS = [
  'job-boards.greenhouse.io',
  'boards.greenhouse.io',
  'jobs.lever.co',
  'jobs.eu.lever.co',
  'jobs.ashbyhq.com',
  'apply.workable.com',
  'myworkdayjobs.com',
];

/** Words as one phrase to search for, with no quote of their own to end it early. */
export const phrase = (words: string) =>
  `"${words.replace(/"/g, ' ').replace(/\s+/g, ' ').trim()}"`;

/**
 * The words of a search for a job's own application page, for the person to run in a tab of their
 * own: its title and company as phrases, on the boards fillfree fills forms on. Only
 * the words: the tab is the person's, with their own search engine, and fillfree never reads what
 * it shows (as SPEC 4.3's "browse boards" only opens links).
 */
export function pageSearchWords({ title, company }: Pick<Listing, 'title' | 'company'>): string {
  const sites = BOARD_HOSTS.map((host) => `site:${host}`).join(' OR ');
  const named = company.trim() === '' ? [] : [phrase(company)];
  return [phrase(title), ...named, `(${sites})`].join(' ');
}

/**
 * The jobs a page the person opened is the application page of: a posting on a board fillfree
 * reads, which its own board lists under a missing job's title, on a board named for that job's
 * company, the same check a search's finds get (`searchedPage`). Each such job, with the page as
 * where it's applied to, given by the person. None for any other page, a posting its board can't
 * confirm (Workday's has no public list), or no missing job it fits; and nothing is asked of a
 * board unless some job is missing and the page is a posting.
 */
export async function recognisedPage(
  address: string,
  jobs: readonly Job[],
  send: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<{ id: string; application: Application }[]> {
  const posting = postingAt(address);
  const board = posting?.company;
  if (posting?.job === undefined || board === undefined) return [];
  const missing = jobs.filter((job) => job.application.state === 'missing');
  if (missing.length === 0) return [];
  const found = await onItsBoard(posting, send);
  const applyAt = applicationOf(posting);
  if (found === undefined || applyAt === undefined) return [];
  return missing.flatMap((job) => {
    if (!boardNamedFor(board, job.company) || titlesAmong(job.title, [found.title]).length === 0) {
      return [];
    }
    const application = Application.safeParse({
      state: 'found',
      posting,
      address: applyAt,
      from: 'person',
      at: now(),
    }).data;
    return application === undefined ? [] : [{ id: job.id, application }];
  });
}
