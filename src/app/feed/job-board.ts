import { canBeAsked, partsHere, postingMarkup } from '../../boards/description';
import { himalayasMarkup } from '../../boards/himalayas';
import { postingAt } from '../../boards/posting';
import { askStartupJob } from '../../boards/startup-jobs';
import { boardFile, boardIndex, type PlaceFile } from '../../job-board/kept';
import { isOnBoard, listedOnBoard, newestFirst, type ListedJob } from '../../job-board/listed';
import { EVERYWHERE, leftOutOf, placesFor, type BoardIndex } from '../../job-board/places';
import { isSoftware } from '../../job-board/software';
import {
  STARTUP_JOBS,
  startupJobsChangedAt,
  startupJobsRefused,
} from '../../job-board/startup-jobs';
import { besides, startupJobsFile, type StartupJobsFile } from '../../job-board/startup-jobs-file';
import { foundOnBoard, type Job } from '../../jobs/job';
import { JobsRepository } from '../../jobs/jobs-repository';
import { countryOfProfile } from '../../jobs/other-boards';
import { postingKeeper, type KeptPosting, type PostingToFetch } from '../../jobs/postings';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { AppDb } from '../../storage/db';
import type { SettingsRepository } from '../../storage/settings';
import { live, type Live } from '../live';
import type { BoardAsks, BoardFits, FitOf, Scored } from './fit-scores';

/*
 * The job board as the Jobs page has it (DESIGN 7, "The job board on the Jobs page"): the jobs in
 * the countries they chose, from the files the background keeps, among the ones the feed kept. A
 * job is kept as the feed's are once it's opened or queued, with its posting read from its
 * board, so everything made for a job is made for it too.
 */

/**
 * When what the board has was last written, each 0 where there's none here: the hosted files, and
 * Startup Jobs' jobs, which this browser reads for itself.
 */
export interface BoardAt {
  files: number;
  startupJobs: number;
}
const NEVER: BoardAt = { files: 0, startupJobs: 0 };

/** Whether nothing's been written between the two. */
export const sameAt = (one: BoardAt, other: BoardAt): boolean =>
  one.files === other.files && one.startupJobs === other.startupJobs;

/** What they chose, and what the board has: as the index says, once the background has asked. */
export interface BoardNow {
  /** The countries they chose: null until they say. */
  places: readonly string[] | null;
  index: BoardIndex | undefined;
  at: BoardAt;
}

/** Who the board is offered to. */
export interface BoardFor {
  /** Whether their work is in software, as the board's jobs are, or there's no profile to say. */
  software: boolean;
  /** Where they can work already, by code, which may be all of the EU; else where they live. */
  theirs: readonly string[];
}

/** Every job the page has, as read at one moment. */
export interface EveryJob {
  /** The feed's and the board's, the newest first. */
  jobs: ListedJob[];
  /**
   * The kept ones that aren't on the board now, or not where they'd work: in no list, and still open
   * at their address.
   */
  unlisted: readonly Job[];
  /**
   * The countries they chose, and of those, the ones whose files haven't come yet: any left out of
   * everywhere with it. One whose file is here and can't be read isn't still to come.
   */
  places: readonly string[];
  coming: readonly string[];
  /** Until they choose: who they are to the board, for whether to ask, and with which ticked. */
  offer?: BoardFor | undefined;
  /** The countries they can work in as they are, as far as is known. */
  theirs: readonly string[];
  /** When the newest the feed found was: none where it's found none. */
  newest: number | undefined;
  /** When what the board has of them was written. */
  at: BoardAt;
  /** When what they last looked at was: 0 before they first have. */
  seenAt: BoardAt;
}

/** When the newest the feed found was, of the kept jobs, the newest first. */
export const newestFound = (kept: readonly Job[]): number | undefined =>
  kept.find((job) => !foundOnBoard(job))?.createdAt;

/** The feed's jobs alone, where the page has no job board, or it can't be read. */
export const feedAlone = (kept: readonly Job[]): EveryJob => ({
  jobs: [...kept],
  unlisted: [],
  places: [],
  coming: [],
  theirs: [],
  newest: newestFound(kept),
  at: NEVER,
  seenAt: NEVER,
});

/** A listing a job's posting can be asked for by, and how. */
interface Asked extends PostingToFetch {
  listing: Pick<Job, 'source' | 'sourceId'>;
}

/** Who someone is to the board: from their profile, and the countries they said they can work in. */
export function boardFor(profile: Profile | undefined, workIn: readonly string[] | null): BoardFor {
  const home = profile && countryOfProfile(profile);
  const roles = [profile?.headline ?? '', profile?.experience[0]?.title ?? ''].filter(Boolean);
  return {
    software: roles.length === 0 || roles.some(isSoftware),
    theirs: workIn !== null && workIn.length > 0 ? workIn : home === undefined ? [] : [home],
  };
}

/** Who the board is for: nothing where that can't be read. */
export async function whoFor(
  profile: () => Promise<Profile | undefined>,
  settings: Pick<SettingsRepository, 'get'>,
): Promise<BoardFor | undefined> {
  try {
    const [theirs, workIn] = await Promise.all([profile(), settings.get('workIn')]);
    return boardFor(theirs, workIn);
  } catch (error) {
    logger.warn('Jobs: who the job board is for couldn’t be read', error);
    return undefined;
  }
}

/** The board's jobs as they're read, for the page to ask of. */
export interface BoardRead extends BoardFits {
  /** Every job, with the ones the feed kept. */
  read: (kept: readonly Job[]) => Promise<EveryJob>;
  /** How many jobs the board has now that aren't among the ones listed. */
  newBeside: (listed: readonly Job[]) => Promise<number>;
}

/** The board's part of the Jobs page, each a stand-in in tests. */
export interface JobBoard {
  /** What they chose and what there is, kept read: nothing until it's first read. */
  now: Live<BoardNow | undefined>;
  /** Keeps the countries they chose: none is no job board. */
  choose: (places: readonly string[]) => Promise<void>;
  /**
   * Has the background get what isn't here, the index and the chosen countries' files: whether all
   * of it came.
   */
  ask: () => Promise<boolean>;
  /** What a job on the board asks, as the files had it when they were last `read`. */
  asks: BoardAsks;
  /** They've looked at the board as it was written at a moment. */
  seen: (at: BoardAt) => void;
  /**
   * Keeps a job on the board, as it's opened, and reads its posting from where it was found: the
   * job as it's kept, which is another where it's one kept already, and its posting as kept. None
   * where the board couldn't be read.
   */
  open: (job: Job) => Promise<{ job: Job; posting: KeptPosting | undefined }>;
}

export function jobBoard(
  db: AppDb,
  settings: Pick<SettingsRepository, 'get' | 'set'>,
  {
    profile,
    ask,
    startupJobsKey,
    send = fetch,
  }: {
    /** The profile in use, where there's one. */
    profile: () => Promise<Profile | undefined>;
    /** Asks the background for the files. */
    ask: () => Promise<boolean>;
    /** Their key for Startup Jobs, where they've given one. */
    startupJobsKey: () => Promise<string | undefined>;
    send?: typeof fetch;
  },
): JobBoard & BoardRead {
  const jobs = new JobsRepository(db);
  const keepPosting = postingKeeper(db, (pieces) => Promise.resolve(partsHere(pieces)));
  /** The files last read, by place, as the page is opened again far more often than they change. */
  let here = new Map<string, PlaceFile>();
  let startupJobs: StartupJobsFile | undefined;
  /** Those of Startup Jobs that the files haven't, for what they were read of. */
  let rest: PlaceFile | undefined;
  /** What the jobs listed last ask, in the files they were in, and their fits worked out since. */
  let listed: { of: string; asks: BoardAsks } = { of: '', asks: () => undefined };
  let worked: { fit: FitOf; fits: Map<string, Scored> } | undefined;
  /** A place's file, and whether it's come: one that can't be read is asked for another day. */
  const fileOf = async (place: string) => {
    try {
      const file = await boardFile(db, place, here.get(place));
      return { place, came: file !== undefined, file };
    } catch (error) {
      logger.warn('Jobs: a place’s file on the job board couldn’t be read', place, error);
      return { place, came: true, file: undefined };
    }
  };
  /** What the files kept hold, in the places chosen, beside the jobs the feed kept. */
  const board = async (places: readonly string[], kept: readonly Job[]) => {
    const read = await Promise.all(placesFor(places).map(fileOf));
    here = new Map(read.flatMap(({ place, file }) => (file === undefined ? [] : [[place, file]])));
    const coming = new Set(read.filter(({ came }) => !came).map(({ place }) => place));
    const files = read.map(({ file }) => file?.file);
    startupJobs = await startupJobsFile(db, startupJobs);
    const out = leftOutOf(places);
    const of = [
      ...read.map(({ place, file }) => `${place} ${file?.of ?? ''}`),
      ...out,
      startupJobs.of,
    ].join(', ');
    const keys = kept.flatMap((job) => (isOnBoard(job) ? [] : job.listed));
    const theirs = keys.filter((key) => key.startsWith(`${STARTUP_JOBS}|`));
    const restOf = [of, ...theirs].join(', ');
    if (rest?.of !== restOf) {
      const hosted = files.filter((file) => file !== undefined);
      const file = besides(startupJobs.file, places, hosted, new Set(theirs));
      rest = { of: restOf, file };
    }
    return {
      ...listedOnBoard([...files, rest.file], kept, new Set(out)),
      of,
      at: startupJobs.at,
      coming: coming.has(EVERYWHERE) ? places : places.filter((place) => coming.has(place)),
    };
  };
  /** Their key for Startup Jobs, unless it was refused the last time it was used. */
  const startupJobsKeyTaken = async () =>
    (await startupJobsRefused(db)) ? undefined : startupJobsKey();
  /**
   * Where a job's posting can be asked for, of what it's listed on: its employer's own board first,
   * then the others as it's kept. Startup Jobs gives one only with a key of theirs, and the New Grad
   * list has none.
   */
  const askedAt = async (job: Job): Promise<Asked[]> => {
    const listings = [job, ...job.alsoOn];
    const employers = listings.flatMap((listing) => {
      const posting = postingAt(listing.listing);
      if (posting === undefined || !canBeAsked(posting)) return [];
      return [{ listing, fetch: () => postingMarkup(posting, send) }];
    });
    const isThere = listings.some(({ source }) => source === STARTUP_JOBS);
    const key = isThere ? await startupJobsKeyTaken() : undefined;
    const others = listings.flatMap((listing): Asked[] => {
      if (listing.source === 'himalayas') {
        return [{ listing, fetch: () => himalayasMarkup(listing.listing, send) }];
      }
      if (listing.source !== STARTUP_JOBS || key === undefined) return [];
      const fetch = async () => (await askStartupJob(listing.sourceId, key, send)).posting;
      // Read again or let go within days, from when it was read (`openedStartupJobs`).
      return [{ listing, readAt: Date.now(), fetch }];
    });
    return [...employers, ...others];
  };
  /**
   * The same, with each of the board's jobs they've kept from elsewhere joined to that one. One that
   * couldn't be is listed as the board has it, beside the one kept.
   */
  const joined = async (places: readonly string[], kept: readonly Job[]) => {
    const read = await board(places, kept);
    if (read.elsewhere.length === 0) return read;
    const now = new Map<string, Job>();
    try {
      for (const job of read.elsewhere) {
        const one = await jobs.join(job);
        if (one !== undefined) now.set(one.id, one);
      }
    } catch (error) {
      logger.warn('Jobs: a job on the board wasn’t joined to the one they’ve kept', error);
    }
    const again = await board(
      places,
      kept.map((job) => now.get(job.id) ?? job),
    );
    return { ...again, jobs: [...again.jobs, ...again.elsewhere] };
  };
  return {
    now: live<BoardNow | undefined>(async () => {
      const [places, index, startupJobs] = await Promise.all([
        settings.get('boardPlaces'),
        boardIndex(db),
        startupJobsChangedAt(db),
      ]);
      return { places, index, at: { files: index?.at ?? 0, startupJobs } };
    }, undefined),
    choose: (places) => settings.set('boardPlaces', [...places]),
    ask: () =>
      ask().catch((error: unknown) => {
        logger.warn('Jobs: the background wasn’t asked for the job board', error);
        return false;
      }),
    async read(kept) {
      const [chosen, index, filesSeenAt, startupJobsSeenAt, them] = await Promise.all([
        settings.get('boardPlaces'),
        boardIndex(db),
        settings.get('boardSeenAt'),
        settings.get('startupJobsSeenAt'),
        whoFor(profile, settings),
      ]);
      const places = chosen ?? [];
      const read = await joined(places, kept);
      const { jobs: onBoard, kept: mine, unlisted, asks, of, coming } = read;
      if (of !== listed.of) worked = undefined;
      listed = { of, asks };
      return {
        jobs: newestFirst([...mine, ...onBoard]),
        unlisted: [...unlisted],
        places,
        coming,
        offer: chosen === null ? them : undefined,
        theirs: them?.theirs ?? [],
        newest: newestFound(kept),
        at: { files: index?.at ?? 0, startupJobs: read.at },
        seenAt: { files: filesSeenAt, startupJobs: startupJobsSeenAt },
      };
    },
    asks: (job) => listed.asks(job),
    worked(fit) {
      if (worked?.fit !== fit) worked = { fit, fits: new Map() };
      return worked.fits;
    },
    async newBeside(listed) {
      const { jobs } = await board((await settings.get('boardPlaces')) ?? [], listed);
      return jobs.length;
    },
    seen({ files, startupJobs }) {
      if (files > 0) void settings.set('boardSeenAt', files).catch(() => undefined);
      if (startupJobs > 0) {
        void settings.set('startupJobsSeenAt', startupJobs).catch(() => undefined);
      }
    },
    async open(job) {
      const kept = await jobs.keepFromBoard(job);
      const from = await askedAt(kept);
      // Each after the first is asked only where those before it gave none: its wouldn't be kept.
      for (const { listing, ...posting } of from) await keepPosting(kept, listing, posting);
      const posting = await db.postings.get(kept.id);
      // None gives it: only another source of the same job may have.
      const none = { jobId: kept.id, from: job.source, stamp: '', parts: [] };
      return { job: kept, posting: posting ?? (from.length === 0 ? none : undefined) };
    },
  };
}
