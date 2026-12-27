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
import type { Job } from '../../jobs/job';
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
export const NEVER: BoardAt = { files: 0, startupJobs: 0 };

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
  /** When what the board has of them was written. */
  at: BoardAt;
  /** When what they last looked at was: 0 before they first have. */
  seenAt: BoardAt;
}

/** The feed's jobs alone, where the page has no job board, or it can't be read. */
export const feedAlone = (kept: readonly Job[]): EveryJob => ({
  jobs: [...kept],
  unlisted: [],
  places: [],
  coming: [],
  theirs: [],
  at: NEVER,
  seenAt: NEVER,
});

/**
 * Whether a job came to the board after what they last looked at was written. On a first look they
 * all came at once, and no one of them is news.
 */
export function cameToBoard(job: Job, { files, startupJobs }: BoardAt): boolean {
  const seenAt = job.source === STARTUP_JOBS ? startupJobs : files;
  return seenAt > 0 && isOnBoard(job) && (job.foundAt ?? 0) > seenAt;
}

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

/** The board's part of the Jobs page, each a stand-in in tests. */
export interface JobBoard extends BoardFits {
  /** What they chose and what there is, kept read: nothing until it's first read. */
  now: Live<BoardNow | undefined>;
  /** Keeps the countries they chose: none is no job board. */
  choose: (places: readonly string[]) => Promise<void>;
  /**
   * Has the background get what isn't here, the index and the chosen countries' files: whether all
   * of it came.
   */
  ask: () => Promise<boolean>;
  /** Every job, with the ones the feed kept. */
  read: (kept: readonly Job[]) => Promise<EveryJob>;
  /** What a job on the board asks, as the files had it when they were last `read`. */
  asks: BoardAsks;
  /** How many jobs the board has now that aren't among the ones listed. */
  newBeside: (listed: readonly Job[]) => Promise<number>;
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
): JobBoard {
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
   * then Himalayas, then Startup Jobs, which gives one only with a key of theirs. The New Grad list
   * has none.
   */
  const askedAt = async (job: Job): Promise<Asked[]> => {
    const listings = [job, ...job.alsoOn];
    const on = (its: string) => listings.filter(({ source }) => source === its);
    const employers = listings.flatMap((listing) => {
      const posting = postingAt(listing.listing);
      if (posting === undefined || !canBeAsked(posting)) return [];
      return [{ listing, fetch: () => postingMarkup(posting, send) }];
    });
    const himalayas = on('himalayas').map((listing) => ({
      listing,
      fetch: () => himalayasMarkup(listing.listing, send),
    }));
    const there = on(STARTUP_JOBS);
    const key = there.length === 0 ? undefined : await startupJobsKeyTaken();
    if (key === undefined) return [...employers, ...himalayas];
    const startupJobs = there.map((listing) => ({
      listing,
      // Read again or let go within days, from when it was read (`openedStartupJobs`).
      readAt: Date.now(),
      fetch: async () => (await askStartupJob(listing.sourceId, key, send)).posting,
    }));
    return [...employers, ...himalayas, ...startupJobs];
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
  const who = async () => {
    try {
      const [theirs, workIn] = await Promise.all([profile(), settings.get('workIn')]);
      return boardFor(theirs, workIn);
    } catch (error) {
      logger.warn('Jobs: who the job board is for couldn’t be read', error);
      return undefined;
    }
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
        who(),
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
