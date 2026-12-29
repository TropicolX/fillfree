import { z } from 'zod';
import { greenhouseBoardMarkup, greenhouseMarkup, type Markup } from '../boards/description';
import type { Listed } from '../boards/listed';
import { listedOn } from '../boards/lookup';
import type { PostingToFetch } from '../jobs/postings';
import { EVERY_20_MINUTES, listingOf, type Source, type Sourced } from './source';

/*
 * An employer's own job board as a source of the feed (SPEC 4.3): its public list of jobs on one of
 * the boards below, each linked to the employer's own page for it, which is where it's applied to.
 * No key, and no terms beyond the board's own: it's fetched at the feed's pace. The boards' hosts
 * are among the sites fillfree may use (SPEC 2.7), but those whose lists any page may read.
 */

/**
 * How long a board has to answer the feed, in milliseconds. A refresh runs in the background with
 * nobody waiting on it, and an employer's whole list can take a board longer than the side
 * panel's few seconds: one of the starter employers' did, in the live check.
 */
const FEED_WAIT = 20_000;

/**
 * The most postings a refresh fetches from a Greenhouse board a job at a time: past it, the rest
 * come from one ask of the board's whole list with its postings, as on the first refresh, where
 * a request a job would be hundreds.
 */
const ONE_AT_A_TIME = 20;

/**
 * How a refresh fetches a Greenhouse board's postings, a job at a time until it has asked for
 * more than `ONE_AT_A_TIME`, then from the whole list, asked once: at once where it's known to need
 * that many.
 */
function greenhouseFetcher(name: string, send: typeof fetch, needs: number) {
  let asked = needs > ONE_AT_A_TIME ? ONE_AT_A_TIME : 0;
  let whole: Promise<ReadonlyMap<string, Markup[]> | undefined> | undefined;
  return (job: string) => async (): Promise<Markup[] | undefined> => {
    asked += 1;
    if (asked <= ONE_AT_A_TIME) return greenhouseMarkup(name, job, send, FEED_WAIT);
    whole ??= greenhouseBoardMarkup(name, send, FEED_WAIT);
    return (await whole)?.get(job);
  };
}

/** The boards whose employers' lists the feed reads. Workday has none fillfree reads. */
export type FeedBoard =
  'greenhouse' | 'lever' | 'ashby' | 'workable' | 'recruitee' | 'teamtailor' | 'personio';

/** Each board's name, as the feed shows it with the jobs from it. */
const NAMES: Readonly<Record<FeedBoard, string>> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  workable: 'Workable',
  recruitee: 'Recruitee',
  teamtailor: 'Teamtailor',
  personio: 'Personio',
};

/** An employer whose board the feed reads: the board, its name there, and its name to show. */
export const Employer = z.object({
  board: z.enum([
    'greenhouse',
    'lever',
    'ashby',
    'workable',
    'recruitee',
    'teamtailor',
    'personio',
  ]),
  /** The employer's name in the board's addresses: `northwind-freight`, or `Northwind Freight`. */
  name: z.string().regex(/^[^/]{1,100}$/),
  /** The employer's name as the feed shows it: "Northwind Freight". */
  company: z.string().min(1).max(300),
  /** On Lever's or Greenhouse's EU instance, whose pages are on hosts of their own. */
  eu: z.literal(true).optional(),
}) satisfies z.ZodType<{ board: FeedBoard }>;
export type Employer = z.infer<typeof Employer>;

/** A job's own page on its employer's board, as the board's addresses have it. */
export function pageOf({ board, name, eu }: Employer, job: string): string {
  const company = encodeURIComponent(name);
  const id = encodeURIComponent(job);
  switch (board) {
    case 'greenhouse':
      return `https://job-boards${eu === true ? '.eu' : ''}.greenhouse.io/${company}/jobs/${id}`;
    case 'lever':
      return `https://jobs${eu === true ? '.eu' : ''}.lever.co/${company}/${id}`;
    case 'ashby':
      return `https://jobs.ashbyhq.com/${company}/${id}`;
    case 'workable':
      return `https://apply.workable.com/${company}/j/${id}/`;
    case 'recruitee':
      return `https://${company}.recruitee.com/o/${id}`;
    case 'teamtailor':
      return `https://${company}.teamtailor.com/jobs/${id}`;
    case 'personio':
      return `https://${company}.jobs.personio.de/job/${id}`;
  }
}

/**
 * The jobs an employer's board has listed, as the feed keeps them, each with its posting or, where
 * its board gives one only when asked, how to fetch it. `isNew` is for an employer none of whose
 * postings are kept, so all of them are needed.
 */
export function listingsOn(
  employer: Employer,
  listed: readonly Listed[],
  send: typeof fetch = fetch,
  isNew = false,
): Sourced[] {
  const { board, name, company } = employer;
  const needs = isNew ? listed.length : 0;
  const fetchOf = board === 'greenhouse' ? greenhouseFetcher(name, send, needs) : undefined;
  return listed.flatMap(({ job, title, place, posting, revised, eu: _, ...facts }) => {
    const listing = listingOf({
      source: board,
      sourceId: `${name}/${job}`,
      title,
      company,
      place,
      listing: pageOf(employer, job),
      ...facts,
    });
    const toFetch: PostingToFetch | undefined = fetchOf && {
      ...(revised !== undefined && { revision: revised }),
      fetch: fetchOf(job),
    };
    const given = posting ?? toFetch;
    return listing === undefined ? [] : [{ ...listing, ...(given && { posting: given }) }];
  });
}

/** What an employer's board is told apart by, as a source of the feed. */
export const sourceKeyOf = ({ board, name }: Employer): string => `${board}:${name}`;

/** The boards that give the same employer whatever the capitals its name is asked for in. */
export const ANY_CASE: ReadonlySet<string> = new Set<FeedBoard>(['ashby', 'greenhouse']);

/** Whether two are one employer on one board, its name there typed with other capitals or not. */
export function isSameEmployer(one: Employer, other: Employer): boolean {
  if (one.board !== other.board) return false;
  return ANY_CASE.has(one.board)
    ? one.name.toLowerCase() === other.name.toLowerCase()
    : one.name === other.name;
}

/** An employer's own board, as a source of the feed. */
export function employerBoard(employer: Employer): Source {
  const { board, name, eu } = employer;
  return {
    id: board,
    key: sourceKeyOf(employer),
    terms: {
      name: NAMES[board],
      linksBack: false,
      fetchEvery: EVERY_20_MINUTES,
      key: 'none',
      links: 'employer',
    },
    async jobs(send = fetch) {
      const listed = (await listedOn(board, name, send, eu === true, FEED_WAIT)) ?? [];
      return listingsOn(employer, listed, send);
    },
  };
}
