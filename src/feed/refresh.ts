import type { Markup } from '../boards/description';
import type { Listing } from '../jobs/job';
import type { PostingToFetch } from '../jobs/postings';
import { EVERY_20_MINUTES, type Source } from './source';

/**
 * How much sooner than its pace a source on the feed's own 20 minutes may be read: the alarm
 * rings late at times, and a refresh that started a few seconds late would otherwise push its
 * sources to the next ring, 40 minutes on. A source whose terms set its own
 * pace is never read sooner than they say.
 */
const SLACK = 2 * 60_000;

/*
 * The feed's refresh (SPEC 4.3): every source that's due, by its own terms' pace,
 * read once, and every listing it gives kept as a job (`JobsRepository.keep`, which keeps the
 * same job from two sources as one), with its posting where the source gives one. Run in the
 * background every 20 minutes. A source that doesn't answer gives nothing and is read again at
 * its next turn; one listing that can't be kept, or a posting that can't be read, is no reason
 * to drop the rest.
 */

/** A job as the refresh keeps it: its id, and the listing it's kept from. */
export interface KeptJob {
  id: string;
  source: string;
  sourceId: string;
}

/** What the refresh needs, each a stand-in in tests. */
export interface RefreshDeps {
  /** The feed's sources now: the employers' boards the person reads, and the others. */
  sources: () => Promise<readonly Source[]>;
  /** Keeps a listing as a job. */
  keep: (listing: Listing) => Promise<KeptJob>;
  /** Keeps a listing's posting, as its markup, for the job it was kept as (`postingKeeper`). */
  keepPosting: (
    job: KeptJob,
    listing: Listing,
    posting: readonly Markup[] | PostingToFetch,
  ) => Promise<void>;
  /** When each source was last read, by its key. */
  readAt: () => Promise<Readonly<Record<string, number>>>;
  /** Notes when a source was read, by its key. */
  wasRead: (key: string, at: number) => Promise<void>;
  now?: () => number;
  send?: typeof fetch;
}

/** What a refresh did: the sources it read, and the listings it kept. */
export interface Refreshed {
  read: string[];
  kept: number;
}

/** Reads every source that's due and keeps what it gives. */
export async function refresh({
  sources,
  keep,
  keepPosting,
  readAt,
  wasRead,
  now = Date.now,
  send = fetch,
}: RefreshDeps): Promise<Refreshed> {
  const [all, last] = await Promise.all([sources(), readAt()]);
  const done: Refreshed = { read: [], kept: 0 };
  // One time for the whole refresh, so a source read after slow ones isn't put a ring back.
  const at = now();
  for (const source of all) {
    // A source never read is due at once; one read before, once its pace allows.
    const before = last[source.key];
    const { fetchEvery } = source.terms;
    const slack = fetchEvery === EVERY_20_MINUTES ? SLACK : 0;
    if (before !== undefined && at - before < fetchEvery - slack) continue;
    // Noted before it's read, so a source that fails isn't asked again until its next turn.
    await wasRead(source.key, at);
    done.read.push(source.key);
    // A source that fails gives nothing this turn, and the others are still read.
    const listings = await source.jobs(send).catch(() => []);
    for (const { posting, ...listing } of listings) {
      let job: KeptJob;
      try {
        job = await keep(listing);
        done.kept += 1;
      } catch {
        // A listing the jobs table refuses is left out; the rest are still kept.
        continue;
      }
      // A posting that can't be read is read again at the source's next turn.
      if (posting !== undefined) await keepPosting(job, listing, posting).catch(() => undefined);
    }
  }
  return done;
}
