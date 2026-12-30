import { postingAt } from '../boards/posting';
import type { AppDb } from '../storage/db';
import { EntityRepository, type RepositoryOptions } from '../storage/entity-repository';
import {
  canBeOne,
  foundOnBoard,
  isKeptAs,
  Job,
  listedKey,
  withListings,
  type Application,
  type JobInput,
  type Listed,
  type Listing,
  type WithOthers,
} from './job';
import { matchOf } from './match';

/** The listing a job is kept from, as one of its other sources' listings is kept. */
const asListed = ({ source, sourceId, listing }: Listing | Job): Listed => ({
  ...{ source, sourceId, listing },
});

/** What the board says of a job, less what fillfree has found out for itself. */
const saidOf = (job: Job): Listing & Pick<Job, 'alsoOn'> => {
  const { source, sourceId, title, company, place, listing, postedAt, workplace, pay } = job;
  return {
    ...{ source, sourceId, title, company, place, listing, alsoOn: job.alsoOn },
    ...(postedAt !== undefined && { postedAt }),
    ...(workplace !== undefined && { workplace }),
    ...(pay !== undefined && { pay }),
  };
};

/** Whether a listing is the employer's own page, on a board fillfree knows: what's applied to. */
const employers = (address: string) => postingAt(address) !== undefined;

/** The jobs fillfree knows of, each kept once however often, and wherever, its listing is seen. */
export class JobsRepository extends EntityRepository<Job, JobInput> {
  constructor(db: AppDb, options?: RepositoryOptions) {
    super(db.jobs, Job, options);
  }

  /**
   * Keeps a listing:
   * - seen before, the job it's kept as, with its words, or its address on another source, as
   *   they are now;
   * - the same job from another source, by its company, title and place (`matchOf`,
   *   `placesFit`), kept with that job, so the person sees it once with every source's link.
   *   The employer's own page comes first. Two listings from one source are two jobs, and a
   *   listing that could be either of two is a job of its own;
   * - otherwise, a new job.
   * Where it's applied to stays as it was found: a listing reworded is still the same employer's
   * page.
   */
  keep(listing: Listing): Promise<Job> {
    return this.keepOr(listing, () => this.create(listing));
  }

  /**
   * Keeps a job on the job board, as they open it or queue it, by the ID and in the place it has
   * there, with the other boards it's on; or gives the job it's kept as already, by the rules above.
   */
  keepFromBoard(job: Job): Promise<Job> {
    const said = saidOf(job);
    return this.keepOr(said, (alsoOn) => this.createAt({ ...said, alsoOn }, job.createdAt, job.id));
  }

  /**
   * Joins a job on the job board, with the other boards it's on, to the one it's kept as already, by
   * the rules above, if any.
   */
  join(job: Job): Promise<Job | undefined> {
    return this.keepOr(saidOf(job), () => Promise.resolve(undefined));
  }

  /** `create` is given the others of the listing's that none is kept as. */
  private keepOr<T>(
    found: WithOthers<Listing>,
    create: (alsoOn: Listed[]) => Promise<T>,
  ): Promise<Job | T> {
    const { alsoOn = [], ...listing } = found;
    return this.table.db.transaction('rw', this.table, async () => {
      const names = [listing, ...alsoOn].map(listedKey);
      const those = await this.table.where('listed').anyOf(names).toArray();
      const keptAs = (name: string) => those.find(({ listed }) => listed.includes(name));
      // The one of this listing, before any of another's: two can be kept that a board has as one.
      const own = keptAs(listedKey(listing));
      const kept = own ?? those.find((job) => isKeptAs(job, found));
      // Each listing is one job's, so none is given to another as well.
      const more = alsoOn.filter((one) => keptAs(listedKey(one)) === undefined);
      if (kept !== undefined) {
        const its = own === undefined ? joined : seenAgain;
        return this.update(kept.id, (job) => withListings(its(job, listing), more));
      }
      const match = matchOf(listing);
      const fits =
        match === ''
          ? []
          : (await this.table.where('match').equals(match).toArray()).filter((job) =>
              canBeOne(job, found),
            );
      // Joined only where it's one job it can be: with two it could be, it's neither, rather
      // than the wrong one.
      const [same] = fits;
      return same === undefined || fits.length > 1
        ? create(more)
        : this.update(same.id, (job) => withListings(joined(job, listing), more));
    });
  }

  /** Every job, the one first kept last first, as the feed lists them. */
  newestFirst(): Promise<Job[]> {
    return this.table.orderBy('createdAt').reverse().toArray();
  }

  /** The jobs first kept after a moment, the last kept first: the feed's new ones, as listed. */
  keptSince(at: number): Promise<Job[]> {
    return this.foundSince(at).reverse().toArray();
  }

  /** How many jobs were first kept after a moment: the feed's new ones since the person looked. */
  newSince(at: number): Promise<number> {
    return this.foundSince(at).count();
  }

  /** The jobs the feed kept after a moment. One kept from the board is there as they opened it. */
  private foundSince(at: number) {
    return this.table
      .where('createdAt')
      .above(at)
      .and((job) => !foundOnBoard(job));
  }

  /** Records where a job is applied to, as far as it's known now. */
  applyAt(id: string, application: Application): Promise<Job> {
    return this.update(id, { application });
  }
}

/**
 * A job with a listing it's kept as seen again: its own words and what its source says of it, or
 * its address on another source.
 */
function seenAgain(job: Job, listing: Listing): Job {
  if (job.source === listing.source && job.sourceId === listing.sourceId) {
    // What its source says of it is as it says now: pay it no longer shows isn't kept.
    return saying(job, listing);
  }
  const alsoOn = job.alsoOn.map((other) =>
    listedKey(other) === listedKey(listing) ? asListed(listing) : other,
  );
  return { ...job, alsoOn };
}

/** A job as a listing says it: its words, and what its source says of it, none of another's. */
function saying(job: Job, listing: Listing): Job {
  const { postedAt, workplace, pay, ...kept } = job;
  return { ...kept, ...listing };
}

/**
 * A job with the same job from another source: the employer's own page first, its words and what
 * it says of it the job's, and every other listing kept with it.
 */
function joined(job: Job, listing: Listing): Job {
  if (employers(listing.listing) && !employers(job.listing)) {
    return { ...saying(job, listing), alsoOn: [asListed(job), ...job.alsoOn] };
  }
  return { ...job, alsoOn: [...job.alsoOn, asListed(listing)] };
}
