import { keepJobsByPlace } from '../job-board/kept';
import type { BoardComing } from '../job-board/coming';
import { hostedIndex, refreshShelves } from '../job-board/kept-shelves';
import { deleteBoardsLeft } from '../job-board/list-as-left';
import { EVERYWHERE, leftOutOf, NOWHERE_SAID, partNamed } from '../job-board/places';
import type { AppDb } from '../storage/db';

/*
 * What's kept of the job board (DESIGN 7, "Every job there is"): how many jobs each country has, for
 * choosing them, and every shelf. Where they turned the board off, no shelf, and no list left with its
 * jobs.
 */

/** Brings how many jobs each country has up to what's hosted. */
export async function boardCounts(db: AppDb, send?: typeof fetch): Promise<void> {
  await keepJobsByPlace(db, await hostedIndex(send));
}

/** Brings it all up to what's hosted, for the countries they see: whether all of it could be had. */
export const boardFiles =
  ({
    db,
    places,
    theirs,
    words,
    tell,
    send,
  }: {
    db: AppDb;
    /** The countries they see jobs in: none where they turned the board off. */
    places: () => Promise<readonly string[]>;
    /** The countries they can work in, by code, which may be all of the EU. */
    theirs: () => Promise<readonly string[]>;
    /** Their profile's words, which say what packs of words to have. */
    words: () => Promise<ReadonlySet<string>>;
    /** Tells how far they've come, as they do. */
    tell?: (coming: BoardComing) => void;
    send?: typeof fetch;
  }) =>
  async (): Promise<boolean> => {
    const chosen = await places();
    if (chosen.length === 0) {
      await db.shelves.clear();
      await deleteBoardsLeft(db);
      return true;
    }
    const hosted = await hostedIndex(send);
    await keepJobsByPlace(db, hosted);
    // Of every country's jobs, the ones where they can work come first.
    const first = chosen.includes(EVERYWHERE)
      ? (await theirs()).flatMap((one) => (one === 'EU' ? [...(partNamed(one) ?? [])] : [one]))
      : chosen.filter((place) => place !== NOWHERE_SAID);
    const out = new Set(leftOutOf(chosen));
    const countries = first.filter((country) => !out.has(country));
    // Looked at again before each file, as they can turn it off while the rest are to come.
    const isOn = async () => (await places()).length > 0;
    const onShare = (come: Omit<BoardComing, 'jobs'>) => tell?.({ jobs: hosted.jobs, ...come });
    return refreshShelves(db, hosted, { countries, words: await words(), isOn, onShare }, send);
  };
