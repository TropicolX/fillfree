import { CAREERS, careersMarkup } from '../../boards/careers';
import { canBeAsked, partsHere, postingMarkup } from '../../boards/description';
import { himalayasMarkup } from '../../boards/himalayas';
import { postingOnSystem } from '../../boards/job-systems';
import { postingAt } from '../../boards/posting';
import { askStartupJob } from '../../boards/startup-jobs';
import { workAtAStartupMarkup } from '../../boards/work-at-a-startup';
import type { BoardComing } from '../../job-board/coming';
import { jobsByPlace } from '../../job-board/kept';
import { shelvesAmong, shelvesHere } from '../../job-board/kept-shelves';
import type { ListedJob } from '../../job-board/listed';
import type { JobsByPlace } from '../../job-board/places';
import {
  STARTUP_JOBS,
  startupJobsChangedAt,
  startupJobsRefused,
} from '../../job-board/startup-jobs';
import { foundOnBoard, type Job } from '../../jobs/job';
import { JobsRepository } from '../../jobs/jobs-repository';
import { postingKeeper, type PostingToFetch } from '../../jobs/postings';
import { logger } from '../../lib/logger';
import type { AppDb } from '../../storage/db';
import type { SettingsRepository } from '../../storage/settings';
import { live, type Live } from '../live';
import { placesSeen } from './board-for';
import { emptyBoards } from './empty-boards';
import type { AskedPosting } from './use-posting';

/*
 * The job board's part of the Jobs page (DESIGN 7, "The job board on the Jobs page"): the countries
 * they chose, the files the background keeps, and a job of its own opened. It's kept as the feed's
 * are once it's opened or queued, with its posting read from its board, so everything made for a job
 * is made for it too. Its jobs are read with the feed's (`read-jobs.ts`).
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

/** Whose jobs they see, and how many each place has, once the background has asked. */
export interface BoardNow {
  /** The countries they chose, or start with: none where they turned the board off. */
  places: readonly string[];
  counts: JobsByPlace | undefined;
  /** How many of its shelves are here, one that's here in part counted as half of one. */
  here: number;
  at: BoardAt;
}

/** Every job the page has, as read at one moment. */
export interface EveryJob {
  /** The kept ones, the newest first. */
  jobs: ListedJob[];
  /**
   * The countries they chose or start with, and of those, the ones whose jobs haven't all come yet:
   * any left out of everywhere with it. One whose shelf is here and can't be read isn't still to come.
   */
  places: readonly string[];
  coming: readonly string[];
  /** The board's shelves that haven't come yet, any country's: nothing until it's known which are. */
  lacks: readonly string[] | undefined;
  /** How many of the board's shelves they were read from, one here in part counted as half. */
  here: number;
  /**
   * Whether the fits of some of them, on the board, are still to come (`fitsHere`), and of some in
   * other countries: the head and the order wait for the first of theirs that fits well, and nothing
   * does for the others'.
   */
  lacksFits?: boolean;
  /** Whether any of theirs on the board has its fit. */
  hasFits?: boolean;
  lacksFitsElsewhere?: boolean;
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
  places: [],
  coming: [],
  lacks: [],
  here: 0,
  theirs: [],
  newest: newestFound(kept),
  at: NEVER,
  seenAt: NEVER,
});

/** A listing a job's posting can be asked for by, and how. */
interface Asked extends PostingToFetch {
  listing: Pick<Job, 'source' | 'sourceId'>;
}

/** The board's part of the Jobs page, each a stand-in in tests. */
export interface JobBoard {
  /** What they chose and what there is, kept read: nothing until it's first read. */
  now: Live<BoardNow | undefined>;
  /** Keeps the countries they chose: none is no job board. */
  choose: (places: readonly string[]) => Promise<void>;
  /**
   * Has the background get how many jobs each place has, and every shelf that isn't here with the
   * packs of their profile's words, or the counts alone: whether all of it came.
   */
  ask: (only?: 'counts') => Promise<boolean>;
  /** How far the files have come, as the background tells it: nothing until it does. */
  coming: Pick<Live<BoardComing | undefined>, 'subscribe' | 'value'>;
  /** They've looked at the board as it was written at a moment. */
  seen: (at: BoardAt) => void;
  /**
   * Keeps a job on the board, as it's opened, and reads its posting from where it was found: the
   * job as it's kept, which is another where it's one kept already, and its posting as kept. None
   * where the board couldn't be read.
   */
  open: (job: Job) => Promise<{ job: Job; posting: AskedPosting | undefined }>;
  /**
   * Asks the browser to let fillfree into every site, so that a job on its employer's own opens with
   * its posting: straight from a press, before any `await`.
   */
  allowEverySite: () => Promise<boolean>;
  /**
   * The company a role's words name whose job board is there and empty, as its name is written: none
   * where there's no such company, or it can't be told now.
   */
  emptyBoardOf: (role: string) => Promise<string | undefined>;
}

export function jobBoard(
  db: AppDb,
  settings: Pick<SettingsRepository, 'get' | 'set'>,
  {
    ask,
    coming,
    startupJobsKey,
    everySite,
    send = fetch,
  }: {
    /** Asks the background for the files, or the counts alone. */
    ask: (only?: 'counts') => Promise<boolean>;
    /** What it tells of them as they come. */
    coming: JobBoard['coming'];
    /** Their key for Startup Jobs, where they've given one. */
    startupJobsKey: () => Promise<string | undefined>;
    /** Every site, to read a posting on an employer's own: whether it's allowed, and asking for it. */
    everySite: { isAllowed: () => Promise<boolean>; allow: () => Promise<boolean> };
    send?: typeof fetch;
  },
): JobBoard {
  const jobs = new JobsRepository(db);
  const keepPosting = postingKeeper(db, (pieces) => Promise.resolve(partsHere(pieces)));
  const emptyBoardIn = emptyBoards(send);
  /** Their key for Startup Jobs, unless it was refused the last time it was used. */
  const startupJobsKeyTaken = async () =>
    (await startupJobsRefused(db)) ? undefined : startupJobsKey();
  /**
   * Where a job's posting can be asked for, of what it's listed on: its employer's own board first,
   * then the others as it's kept. Startup Jobs gives one only with a key of theirs, an employer's own
   * site that's on no system many are on only where fillfree is let into every site, and the New Grad
   * list has none. And whether it's on an employer's site with that leave still to be given.
   */
  const askedAt = async (job: Job): Promise<{ from: Asked[]; needsEverySite: boolean }> => {
    const listings = [job, ...job.alsoOn];
    const employers = listings.flatMap((listing) => {
      const posting = postingAt(listing.listing);
      if (posting === undefined || !canBeAsked(posting)) return [];
      return [{ listing, fetch: () => postingMarkup(posting, send) }];
    });
    const isThere = listings.some(({ source }) => source === STARTUP_JOBS);
    const key = isThere ? await startupJobsKeyTaken() : undefined;
    const isOnOwnSite = listings.some(({ source }) => source === CAREERS);
    const needsEverySite = isOnOwnSite && !(await everySite.isAllowed());
    const others = listings.flatMap((listing): Asked[] => {
      if (listing.source === 'himalayas') {
        return [{ listing, fetch: () => himalayasMarkup(listing.listing, send) }];
      }
      if (listing.source === 'work-at-a-startup') {
        return [{ listing, fetch: () => workAtAStartupMarkup(listing.listing, send) }];
      }
      if (listing.source === CAREERS) {
        const { listing: at } = listing;
        const ask = postingOnSystem(at);
        if (ask !== undefined) return [{ listing, fetch: () => ask(send) }];
        const { title } = job;
        return needsEverySite
          ? []
          : [{ listing, fetch: () => careersMarkup({ listing: at, title }, send) }];
      }
      if (listing.source !== STARTUP_JOBS || key === undefined) return [];
      const fetch = async () => (await askStartupJob(listing.sourceId, key, send)).posting;
      // Read again or let go within days, from when it was read (`openedStartupJobs`).
      return [{ listing, readAt: Date.now(), fetch }];
    });
    return { from: [...employers, ...others], needsEverySite };
  };
  return {
    now: live<BoardNow | undefined>(async () => {
      const [places, counts, shelves, startupJobs] = await Promise.all([
        placesSeen(settings),
        jobsByPlace(db),
        shelvesHere(db),
        startupJobsChangedAt(db),
      ]);
      const here = shelvesAmong(shelves?.shelves ?? {});
      return { places, counts, here, at: { files: shelves?.at ?? 0, startupJobs } };
    }, undefined),
    choose: (places) => settings.set('boardPlaces', [...places]),
    coming,
    ask: (only) =>
      ask(only).catch((error: unknown) => {
        logger.warn('Jobs: the background wasn’t asked for the job board', error);
        return false;
      }),
    seen({ files, startupJobs }) {
      if (files > 0) void settings.set('boardSeenAt', files).catch(() => undefined);
      if (startupJobs > 0) {
        void settings.set('startupJobsSeenAt', startupJobs).catch(() => undefined);
      }
    },
    async open(job) {
      const kept = await jobs.keepFromBoard(job);
      const { from, needsEverySite } = await askedAt(kept);
      // Each after the first is asked only where those before it gave none: its wouldn't be kept.
      for (const { listing, ...posting } of from) await keepPosting(kept, listing, posting);
      const posting = await db.postings.get(kept.id);
      // None gives it: only another source of the same job may have.
      const none = { jobId: kept.id, from: job.source, stamp: '', parts: [], needsEverySite };
      return { job: kept, posting: posting ?? (from.length === 0 ? none : undefined) };
    },
    allowEverySite: everySite.allow,
    async emptyBoardOf(role) {
      // Nothing's asked for where they turned the board off.
      if ((await placesSeen(settings)).length === 0) return undefined;
      return emptyBoardIn(role).catch((error: unknown) => {
        logger.warn('Jobs: the companies with nothing open couldn’t be read', error);
        return undefined;
      });
    },
  };
}
