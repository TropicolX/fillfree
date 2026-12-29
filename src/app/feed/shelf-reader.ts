import {
  boardHere,
  type BoardHere,
  type FitsHere,
  fitsHere,
  jobsThere,
  newSince,
} from '../../job-board/board-here';
import type { OnBoard } from '../../job-board/listed';
import { comingTo } from '../../job-board/shelves';
import { AWAY, keptBeside, THERE } from '../../job-board/table-kept';
import { againstOf, type FitAgainst } from '../../jobs/fit/against';
import type { Job } from '../../jobs/job';
import { JobsRepository } from '../../jobs/jobs-repository';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { AppDb } from '../../storage/db';
import type { SettingsRepository } from '../../storage/settings';
import type { TableHere } from './asked-jobs';
import { placesUntilChosen, theirCountries } from './board-for';
import { newestFound } from './job-board';
import type { ReadBoard } from './read-jobs';

/*
 * The job board's jobs beside the kept ones, from the shelves it's kept on (`board-here.ts`): the
 * board's stay in their table, and only the ones someone has kept are read as jobs of their own.
 */

/** The fits of the board's jobs, by their places in its table, as the list has them. */
interface Fits extends Pick<FitsHere, 'known' | 'fitAt'> {
  fits: NonNullable<TableHere['fits']>;
}

/** The names of the listings some jobs are kept as. */
const namesOf = (kept: readonly Job[]): ReadonlySet<string> =>
  new Set(kept.flatMap(({ listed }) => listed));

/** Which of the board's jobs are in the places chosen, beside the ones they've kept. */
const thereIn = (here: BoardHere, places: readonly string[], kept: readonly Job[]) => ({
  // With no places none of the board's is listed, so there's none to wait for.
  isWhole: here.isWhole || places.length === 0,
  there: jobsThere(here, places, namesOf(kept)),
});

export function shelfReader({
  db,
  settings,
  profile,
}: {
  db: AppDb;
  settings: Pick<SettingsRepository, 'get'>;
  /** The profile in use, where there's one. */
  profile: () => Promise<Profile | undefined>;
}): ReadBoard {
  const jobs = new JobsRepository(db);
  /** The board as it was last read, as the page is opened again far more often than it changes. */
  let last: BoardHere | undefined;
  /** The fits of its jobs, once every one is known, and what they were worked out from. */
  let worked: (Fits & { here: BoardHere['table']; against: FitAgainst }) | undefined;

  const fitsOf = async (here: BoardHere, against: FitAgainst): Promise<Fits | undefined> => {
    if (worked?.here === here.table && worked.against === against) return worked;
    const read = await fitsHere(db, here, against);
    const { speaks } = againstOf(against) ?? {};
    if (read === undefined || speaks === undefined) return undefined;
    const fits = {
      table: read.fits,
      lacks: (languages: readonly string[]) => languages.find((language) => !speaks(language)),
    };
    // Those not known are once the rest of their words have come, with nothing else changed.
    const { known, fitAt } = read;
    if (known.every((is) => is === 1)) worked = { here: here.table, against, fits, known, fitAt };
    return { fits, known, fitAt };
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

  return async (found, against) => {
    const [here, chosen, files, startupJobs, them] = await Promise.all([
      boardHere(db, last),
      settings.get('boardPlaces'),
      settings.get('boardSeenAt'),
      settings.get('startupJobsSeenAt'),
      theirCountries(profile, settings),
    ]);
    last = here;
    const places = chosen ?? placesUntilChosen(them);
    const { table, lists } = here;
    const beside = thereIn(here, places, found);
    const elsewhere = keptBeside(table, found, beside).elsewhere();
    const kept = elsewhere.length === 0 ? found : await joined(found, elsewhere);
    const measured =
      against &&
      (await fitsOf(here, against).catch((error: unknown) => {
        logger.warn('Jobs: the fits of the board’s jobs couldn’t be worked out', error);
        return undefined;
      }));
    /** Whether the fit of any where they look, or elsewhere, is known, or isn't yet. */
    const hasAny = (where: number, known: 0 | 1) =>
      beside.there.some((is, at) => is === where && measured?.known[at] === known);
    return {
      every: {
        ...{ jobs: [...kept], places, coming: comingTo(here.coming, places) },
        ...{ here: here.shelves, lacks: here.coming && [...here.coming] },
        // Those of a shelf in these places that's here in part are measured with more to come.
        lacksFits:
          hasAny(THERE, 0) || (comingTo(here.inPart, places).length > 0 && hasAny(THERE, 1)),
        hasFits: hasAny(THERE, 1),
        lacksFitsElsewhere: hasAny(AWAY, 0),
        theirs: them ?? [],
        newest: newestFound(kept),
        at: here.at,
        seenAt: { files, startupJobs },
      },
      over: {
        ...{ table, lists, fits: measured?.fits, fitAt: measured?.fitAt, ...beside },
      },
      async newBeside(listed) {
        last = await boardHere(db, last);
        const now = thereIn(last, places, listed);
        // One that will be joined to a job they've kept is no more of them.
        const joining = keptBeside(last.table, listed, now).elsewhere();
        return newSince(here, last, now.there, namesOf([...listed, ...joining]));
      },
    };
  };
}
