import {
  boardHere,
  type BoardHere,
  comingTo,
  fitAt,
  fitsHere,
  jobsThere,
  newSince,
} from '../../job-board/board-here';
import type { OnBoard } from '../../job-board/listed';
import { keptBeside } from '../../job-board/table-kept';
import { againstOf, type FitAgainst } from '../../jobs/fit/against';
import type { Job } from '../../jobs/job';
import { JobsRepository } from '../../jobs/jobs-repository';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { AppDb } from '../../storage/db';
import type { SettingsRepository } from '../../storage/settings';
import { JobsHere, type TableHere } from './asked-jobs';
import { whoFor } from './board-for';
import type { PostingsOf } from './fit-scores';
import { type EveryJob, feedAlone, newestFound } from './job-board';
import { type ReadJobs, scoresBy } from './read-jobs';

/*
 * Reads every job there is from the shelves the job board is kept on (`board-here.ts`): the board's
 * jobs stay in their table, and only the ones someone has kept are read as jobs of their own.
 */

/** The names of the listings some jobs are kept as. */
const namesOf = (kept: readonly Job[]): ReadonlySet<string> =>
  new Set(kept.flatMap(({ listed }) => listed));

/** Which of the board's jobs are in the places chosen, beside the ones they've kept. */
const thereIn = (here: BoardHere, places: readonly string[], kept: readonly Job[]) => ({
  // With no places none of the board's is listed, so there's none to wait for.
  isWhole: here.isWhole || places.length === 0,
  there: jobsThere(here, places, namesOf(kept)),
});

/** Every job the board has here, and the ones they've kept. */
interface Read {
  every: EveryJob;
  over?: TableHere;
  board?: { newBeside: (kept: readonly Job[]) => Promise<number> };
}

export function shelfReader({
  db,
  settings,
  profile,
  postings,
}: {
  db: AppDb;
  settings: Pick<SettingsRepository, 'get'>;
  /** The profile in use, where there's one. */
  profile: () => Promise<Profile | undefined>;
  /** Each kept job's posting, for its fit. */
  postings: PostingsOf;
}): ReadJobs {
  const jobs = new JobsRepository(db);
  const scoresOf = scoresBy(postings);
  /** The board as it was last read, as the page is opened again far more often than it changes. */
  let last: BoardHere | undefined;
  /** The fits of its jobs, once every one is known, and what they were worked out from. */
  let worked:
    { here: BoardHere['table']; against: FitAgainst; fits: TableHere['fits'] } | undefined;

  const fitsOf = async (here: BoardHere, against: FitAgainst): Promise<TableHere['fits']> => {
    if (worked?.here === here.table && worked.against === against) return worked.fits;
    const read = await fitsHere(db, here, against);
    const { speaks } = againstOf(against) ?? {};
    if (read === undefined || speaks === undefined) return undefined;
    const fits = {
      table: read.fits,
      lacks: (languages: readonly string[]) => languages.find((language) => !speaks(language)),
    };
    // Those not known are once the rest of their words have come, with nothing else changed.
    if (read.known.every((is) => is === 1)) worked = { here: here.table, against, fits };
    return fits;
  };

  /**
   * The kept jobs, with each of the board's that they've kept from elsewhere joined to that one. One
   * that couldn't be is listed as the board has it, beside the one kept.
   */
  const joined = async (kept: readonly Job[], elsewhere: readonly OnBoard[]): Promise<Job[]> => {
    const now = new Map<string, Job>();
    try {
      for (const job of elsewhere) {
        const one = await jobs.join(job);
        if (one !== undefined) now.set(one.id, one);
      }
    } catch (error) {
      logger.warn('Jobs: a job on the board wasn’t joined to the one they’ve kept', error);
    }
    return kept.map((job) => now.get(job.id) ?? job);
  };

  const read = async (found: readonly Job[], against: FitAgainst | undefined): Promise<Read> => {
    const [here, chosen, files, startupJobs, them] = await Promise.all([
      boardHere(db, last),
      settings.get('boardPlaces'),
      settings.get('boardSeenAt'),
      settings.get('startupJobsSeenAt'),
      whoFor(profile, settings),
    ]);
    last = here;
    const places = chosen ?? [];
    const { table, lists } = here;
    const beside = thereIn(here, places, found);
    const elsewhere = keptBeside(table, found, beside).elsewhere();
    const kept = elsewhere.length === 0 ? found : await joined(found, elsewhere);
    const fits =
      against &&
      (await fitsOf(here, against).catch((error: unknown) => {
        logger.warn('Jobs: the fits of the board’s jobs couldn’t be worked out', error);
        return undefined;
      }));
    return {
      every: {
        ...{ jobs: [...kept], unlisted: [], places, coming: comingTo(here, places) },
        offer: chosen === null ? them : undefined,
        theirs: them?.theirs ?? [],
        newest: newestFound(kept),
        at: here.at,
        seenAt: { files, startupJobs },
      },
      over: {
        ...{ table, lists, fits, ...beside },
        fitAt:
          against &&
          ((at) =>
            fitAt(db, here, against, at).catch((error: unknown) => {
              logger.warn('Jobs: a job’s fit couldn’t be read from the board', error);
              return undefined;
            })),
      },
      board: {
        async newBeside(kept) {
          last = await boardHere(db, last);
          const now = thereIn(last, places, kept);
          // One that will be joined to a job they've kept is no more of them.
          const joining = keptBeside(last.table, kept, now).elsewhere();
          return newSince(here, last, now.there, namesOf([...kept, ...joining]));
        },
      },
    };
  };

  return async ({ since, fit, before }) => {
    const kept = await jobs.newestFirst();
    // The feed's are still listed where the board's can't be read.
    const { every, over, board } = await read(kept, fit?.against).catch((error: unknown): Read => {
      logger.warn('Jobs: the job board couldn’t be read', error);
      return { every: feedAlone(kept) };
    });
    const shown = before?.();
    const look = shown?.read.look ?? { feed: since, ...every.seenAt };
    const scores = fit && scoresOf(fit);
    return new JobsHere(every, { look, readAt: Date.now(), scores, over, board }, shown);
  };
}
