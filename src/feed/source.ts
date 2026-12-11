import type { Markup } from '../boards/description';
import { factsOf, type Facts } from '../jobs/facts';
import { JobFields, type Listing } from '../jobs/job';
import type { PostingToFetch } from '../jobs/postings';

/*
 * The feed's sources: each says what its own terms ask of fillfree, and gives its
 * jobs as listings. What each source allows was read from its terms;
 * a source whose terms don't allow this use isn't built.
 */

/** What a source's links are: the employer's own page, its own listing, or a redirect through it. */
export type LinkKind = 'employer' | 'listing' | 'redirect';

/** What a source's terms ask of fillfree. */
export interface SourceTerms {
  /** Its name, shown with every job from it. */
  name: string;
  /**
   * Where its terms ask for a link back: each job is shown with its own listing's address, and
   * the source named. Nothing where they don't.
   */
  linksBack: boolean;
  /** The least time between two fetches, in milliseconds. */
  fetchEvery: number;
  /** Whether it needs a key of the person's own: a shared key can't ship in open-source code. */
  key: 'none' | 'person';
  /** What its links are. Only an employer's page is applied to; any other is found from there. */
  links: LinkKind;
}

/**
 * A listing as a source gives it, with its posting's markup where the source gives that too, or
 * how to fetch it where the source gives it only when asked.
 */
export type Sourced = Listing & { posting?: readonly Markup[] | PostingToFetch };

/** One of the feed's sources. */
export interface Source {
  /** fillfree's own name for it: its listings' `source`. */
  id: string;
  /**
   * What its pace is kept by: its `id`, or for an employer's board the board and the employer,
   * as every employer on a board shares the board's `id`.
   */
  key: string;
  terms: SourceTerms;
  /** Its jobs now, as listings; none where it doesn't answer, or answers in a shape it doesn't know. */
  jobs(send?: typeof fetch): Promise<Sourced[]>;
}

/** How often the feed refreshes (SPEC 4.3), for a source whose terms set no pace of their own. */
export const EVERY_20_MINUTES = 20 * 60 * 1000;

const Checked = JobFields.pick({
  source: true,
  sourceId: true,
  title: true,
  company: true,
  place: true,
  listing: true,
  postedAt: true,
  workplace: true,
  pay: true,
});

/**
 * A listing as a job can keep it, with its words cut to the lengths a job keeps, and what its
 * source says of it beyond them; nothing for one with no title, or an address that isn't a web
 * page's.
 */
export function listingOf(
  parts: {
    source: string;
    sourceId: string;
    title: string;
    company: string;
    place: string;
    listing: string;
  } & Facts,
): Listing | undefined {
  const cut = (words: string) => words.trim().slice(0, 300);
  const { postedAt, workplace, pay, ...said } = parts;
  return Checked.safeParse({
    ...said,
    ...factsOf({ postedAt, workplace, pay }),
    title: cut(said.title),
    company: cut(said.company),
    place: cut(said.place),
  }).data;
}
