import { partsHere } from '../../boards/description';
import { type Employer, isSameEmployer, listingsOn, sourceKeyOf } from '../../feed/employer-board';
import { employersInFeed } from '../../feed/employers-in-feed';
import { findEmployer } from '../../feed/find-employer';
import { employerPointedAt, type Pointed } from '../../feed/pointed-at';
import type { Sourced } from '../../feed/source';
import type { Job } from '../../jobs/job';
import { JobsRepository } from '../../jobs/jobs-repository';
import { MADE_IN, madeOf } from '../../jobs/made-of';
import { postingKeeper } from '../../jobs/postings';
import { bring } from '../../job-board/bring';
import type { AppDb } from '../../storage/db';
import type { SettingsRepository } from '../../storage/settings';

/*
 * A company fillfree doesn't know, looked for as they ask (DESIGN 7, "A company by its name"). What
 * it has on the job boards is kept as the feed keeps it, with the postings, so it's listed and
 * scored then and there, and its board is one of those the feed reads from then on.
 */

/**
 * What came of looking: where it's on one of the boards, what the feed calls it, how many jobs it
 * has, and how to undo it.
 */
export type LookedUp =
  | { is: 'added'; company: string; open: number; undo: () => Promise<void> }
  | { is: 'not-found' | 'no-answer' | 'unread' };

/**
 * Looks for a company by its name, or where they point: `unread` is a site of its own that couldn't
 * be. It rejects where what was found couldn't be kept.
 */
export type LookFor = (company: string, pointed?: Pointed) => Promise<LookedUp>;

/** How many postings are asked for at once, where a board gives each on its own. */
const AT_ONCE = 6;

/** How long the jobs wait for them, in milliseconds: they're listed without a fit after that. */
const LONGEST = 8_000;

export function employerLookUp({
  db,
  settings,
  send = fetch,
  longest = LONGEST,
}: {
  db: AppDb;
  settings: Pick<SettingsRepository, 'get' | 'update'>;
  send?: typeof fetch;
  longest?: number;
}): LookFor {
  const jobs = new JobsRepository(db);
  const keepPosting = postingKeeper(db, (pieces) => Promise.resolve(partsHere(pieces)));

  /** Puts an employer among those the feed reads: the one that was there, where it was. */
  const addToFeed = async (employer: Employer): Promise<Employer | undefined> => {
    let there: Employer | undefined;
    const before = await employersInFeed(settings);
    await settings.update('feedEmployers', (chosen) => {
      const all = chosen ?? [...before];
      there = all.find((each) => isSameEmployer(each, employer));
      return there === undefined ? [...all, employer] : all;
    });
    return there;
  };

  /** Keeps each job, giving those that weren't kept already. */
  const keepAll = async (listings: readonly Sourced[]) => {
    const before = new Set(await db.jobs.toCollection().primaryKeys());
    const kept = new Map<string, { job: Job; from: Sourced }>();
    for (const from of listings) {
      const { posting: _, ...listing } = from;
      // One the jobs table refuses is left out, as in the feed's refresh.
      const job = await jobs.keep(listing).catch(() => undefined);
      if (job !== undefined) kept.set(listing.sourceId, { job, from });
    }
    const added = [...kept.values()].map(({ job }) => job.id).filter((id) => !before.has(id));
    return { kept, added };
  };

  /** Lets go of jobs, but for any they've made something of since. */
  const letGo = (ids: readonly string[]) =>
    db.transaction('rw', [db.jobs, db.postings, ...MADE_IN], async () => {
      const inUse = await madeOf(db, ids);
      const going = ids.filter((id) => !inUse.has(id));
      await db.jobs.bulkDelete(going);
      await db.postings.bulkDelete(going);
    });

  return async (company, pointed) => {
    const found = await (pointed === undefined
      ? findEmployer(company, send)
      : employerPointedAt(company, pointed, send));
    if (found.is !== 'found') return found;
    const { employer, jobs: listed } = found;
    const key = sourceKeyOf(employer);
    const there = await addToFeed(employer);
    const isNew = there === undefined;
    // As the feed has it: its jobs are kept under both of its names, there and to show.
    const { name, company: called } = there ?? employer;
    const keptAs = { ...employer, name, company: called };
    const listings = listingsOn(keptAs, listed, send, isNew);
    const { kept, added } = await keepAll(listings);
    let isUndone = false;
    const postings = bring([...kept.keys()], AT_ONCE, async (each) => {
      const { job, from } = kept.get(each) ?? {};
      if (isUndone || job === undefined || from?.posting === undefined) return;
      // One that can't be read is asked for again at the feed's next turn.
      await keepPosting(job, from, from.posting).catch(() => undefined);
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waited = new Promise((resolve) => {
      timer = setTimeout(resolve, longest);
    });
    await Promise.race([postings, waited]);
    clearTimeout(timer);
    return {
      is: 'added',
      company: called,
      open: listed.length,
      undo: async () => {
        isUndone = true;
        if (isNew) {
          await settings.update('feedEmployers', (all) =>
            (all ?? []).filter((each) => sourceKeyOf(each) !== key),
          );
        }
        await letGo(added);
        // Any posting that was still on its way is kept as it comes.
        void postings.then(() => letGo(added)).catch(() => undefined);
      },
    };
  };
}
