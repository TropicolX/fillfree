import type { BoardFile } from '../../job-board/file';
import { boardFile, boardIndex } from '../../job-board/kept';
import { isOnBoard, listedOnBoard, newestFirst } from '../../job-board/listed';
import { placesFor, type BoardIndex } from '../../job-board/places';
import type { Job } from '../../jobs/job';
import { logger } from '../../lib/logger';
import type { AppDb } from '../../storage/db';
import type { SettingsRepository } from '../../storage/settings';
import { live, type Live } from '../live';
import type { BoardAsks } from './fit-scores';

/*
 * The job board as the Jobs page has it (DESIGN 7, "The job board on the Jobs page"): the jobs in
 * the countries they chose, from the files the background keeps, among the ones the feed kept.
 */

/** What they chose, and what the board has: as the index says, once the background has asked. */
export interface BoardNow {
  /** The countries they chose: null until they say. */
  places: readonly string[] | null;
  index: BoardIndex | undefined;
}

/** Every job the page has, as read at one moment. */
export interface EveryJob {
  /** The feed's and the board's, the newest first. */
  jobs: Job[];
  /**
   * The kept ones that aren't on the board now, or not where they'd work: in no list, and still open
   * at their address.
   */
  unlisted: readonly Job[];
  /** The countries they chose, and of those, the ones whose files aren't here yet. */
  places: readonly string[];
  coming: readonly string[];
  /** When the board's files were written: none where there are none here. */
  at: number | undefined;
  /** When the ones they last looked at were: 0 before they first have. */
  seenAt: number;
}

/** The feed's jobs alone, where the page has no job board, or it can't be read. */
export const feedAlone = (kept: readonly Job[]): EveryJob => ({
  jobs: [...kept],
  unlisted: [],
  places: [],
  coming: [],
  at: undefined,
  seenAt: 0,
});

/**
 * Whether a job came to the board after what they last looked at was written. On a first look they
 * all came at once, and no one of them is news.
 */
export const cameToBoard = (job: Job, seenAt: number): boolean =>
  seenAt > 0 && isOnBoard(job) && (job.foundAt ?? 0) > seenAt;

/** The board's part of the Jobs page, each a stand-in in tests. */
export interface JobBoard {
  /** What they chose and what there is, kept read: nothing until it's first read. */
  now: Live<BoardNow | undefined>;
  /** Every job, with the ones the feed kept. */
  read: (kept: readonly Job[]) => Promise<EveryJob>;
  /** What each job on the board asks, by its id, as the files last read have it. */
  asks: BoardAsks;
  /** They've looked at the board as it was written at a moment. */
  seen: (at: number) => void;
}

/** A place's file, or that it isn't here: one that can't be read is asked for again another day. */
const fileOf = (db: AppDb, place: string): Promise<BoardFile | undefined> =>
  boardFile(db, place).catch((error: unknown) => {
    logger.warn('Jobs: a place’s file on the job board couldn’t be read', place, error);
    return undefined;
  });

export function jobBoard(db: AppDb, settings: Pick<SettingsRepository, 'get' | 'set'>): JobBoard {
  let asksNow: BoardAsks = () => undefined;
  return {
    now: live<BoardNow | undefined>(
      async () => ({ places: await settings.get('boardPlaces'), index: await boardIndex(db) }),
      undefined,
    ),
    async read(kept) {
      const [places, index, seenAt] = await Promise.all([
        settings.get('boardPlaces').then((chosen) => chosen ?? []),
        boardIndex(db),
        settings.get('boardSeenAt'),
      ]);
      const files = new Map(
        await Promise.all(
          placesFor(places).map(async (place) => [place, await fileOf(db, place)] as const),
        ),
      );
      const { jobs: onBoard, unlisted, asks } = listedOnBoard([...files.values()], kept);
      asksNow = asks;
      return {
        jobs: newestFirst([...kept.filter((job) => !unlisted.has(job)), ...onBoard]),
        unlisted: [...unlisted],
        places,
        coming: places.filter((place) => files.get(place) === undefined),
        at: index?.at,
        seenAt,
      };
    },
    asks: (id) => asksNow(id),
    seen(at) {
      void settings.set('boardSeenAt', at).catch(() => undefined);
    },
  };
}
