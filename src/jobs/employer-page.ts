import { CAREERS } from '../boards/careers';
import { findOnBoards } from '../boards/lookup';
import { onlyGoesOn } from '../boards/new-grad';
import { applicationOf, postingAt } from '../boards/posting';
import { Application, LONGEST_WORDS, MOST_CHOICES, type Job, type Listing } from './job';

/**
 * Where a job is applied to, where that's known without looking anything up: the employer's page
 * found for it, or the listing itself where it's on the employer's own board. Nothing for one
 * whose employer's page hasn't been found yet: a board's listing is never where it's applied to.
 */
export function whereToApply(job: Job): string | undefined {
  if (job.application.state === 'found') {
    // Made afresh, as one kept a while ago can be the posting, where the form's own is better.
    const { posting, address } = job.application;
    return applicationOf(posting) ?? address;
  }
  const own = postingAt(job.listing);
  if (own?.job !== undefined) return applicationOf(own) ?? job.listing;
  if (appliedByListing(job)) return undefined;
  // Its page on its employer's own site, wherever else it was found, and then the New Grad list's
  // own link, which goes on to that page.
  return onItsOwnSite(job) ?? [job, ...job.alsoOn].map(({ listing }) => listing).find(onlyGoesOn);
}

/** A job's page on its employer's own careers site, where it was found on one. */
export const onItsOwnSite = (job: Job): string | undefined =>
  [job, ...job.alsoOn].find(({ source }) => source === CAREERS)?.listing;

/**
 * Whether a job is applied to at a page known to be its form. The New Grad list's link goes on to
 * one that isn't, and a page on its employer's own site may only lead to its form.
 */
export function opensItsForm(job: Job): boolean {
  const address = whereToApply(job);
  return address !== undefined && !onlyGoesOn(address) && address !== onItsOwnSite(job);
}

/**
 * The boards whose jobs are applied to by their own link, by each's `id`: Himalayas' terms ask for
 * it, and Work at a Startup takes applications itself.
 */
const BY_THEIR_LINK: ReadonlySet<string> = new Set(['himalayas', 'work-at-a-startup']);

/**
 * Whether a job is applied to by its listing, on the board it was found on: its employer's page
 * is never looked for, or given in the listing's place.
 */
export const appliedByListing = ({ source }: Pick<Job, 'source'>): boolean =>
  BY_THEIR_LINK.has(source);

/** No employer's board could be reached to look a job up: offline, or each one timed out. */
export class BoardsUnreachable extends Error {
  override name = 'BoardsUnreachable';
  constructor() {
    super('No employer’s board could be reached.');
  }
}

/** What was worked out, if a job can keep it; else that it's missing. */
const kept = (application: Application, at: number): Application =>
  Application.safeParse(application).data ?? { state: 'missing', at };

/**
 * Where a job is applied to, found without going through the board it was listed on: a board is
 * where a job is found, never where it's applied to.
 *
 * A listing that is itself on an employer's board is the answer, with nothing looked up. Any
 * other is looked up on the employers' boards by its company's name, its title and its place:
 * one posting is the employer's page, more than one are choices for the person, and none means
 * it's missing. Where no board could be reached at all, it throws `BoardsUnreachable`, as that
 * says nothing about the job. Nothing here opens the listing's page or follows its "apply" link,
 * and the only address it ever gives is one on an employer's own board.
 *
 * What it gives is always something a job can keep. A big employer lists one title in more
 * places than are kept, with more words than are kept: the first of them are the choices, cut to
 * length, and anything a board sent that still isn't an application counts as missing.
 */
export async function applicationFor(
  listing: Listing,
  send: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<Application> {
  const own = postingAt(listing.listing);
  if (own?.job !== undefined) {
    // Workday's form can't be made from a posting's parts: the job's own page leads to it.
    const address = applicationOf(own) ?? listing.listing;
    return kept({ state: 'found', posting: own, address, from: 'listing', at: now() }, now());
  }
  // A board that answers at all, if only "not found", has said; one that can't be reached hasn't.
  // A name with nothing to guess from asks none, and that's no answer either way.
  let asked = 0;
  let reached = 0;
  const counted: typeof fetch = async (...request) => {
    asked += 1;
    const answer = await send(...request);
    reached += 1;
    return answer;
  };
  const found = await findOnBoards(
    { company: listing.company, title: listing.title, place: listing.place ?? '' },
    counted,
  );
  const [only, ...more] = found;
  // Boards asked and none reached is no answer: nothing is kept, so it's looked for again. A
  // name that leaves nothing to ask is missing, as no asking would find it.
  if (only === undefined && asked > 0 && reached === 0) throw new BoardsUnreachable();
  if (only === undefined) return { state: 'missing', at: now() };
  if (more.length > 0) {
    const choices = found.slice(0, MOST_CHOICES).map(({ posting, title, place }) => ({
      posting,
      title: title.slice(0, LONGEST_WORDS),
      place: place.slice(0, LONGEST_WORDS),
    }));
    return kept({ state: 'several', choices, at: now() }, now());
  }
  const address = applicationOf(only.posting);
  return address === undefined
    ? { state: 'missing', at: now() }
    : kept({ state: 'found', posting: only.posting, address, from: 'lookup', at: now() }, now());
}
