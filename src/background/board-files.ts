import { refreshBoard } from '../job-board/kept';
import { refreshShelves } from '../job-board/kept-shelves';
import { EVERYWHERE, leftOutOf, NOWHERE_SAID, partNamed } from '../job-board/places';
import type { AppDb } from '../storage/db';

/*
 * What's kept of the job board, for the countries someone chose (DESIGN 7, "Every job there is"):
 * how many jobs each country has, for choosing them, and every shelf. No shelf where they chose none.
 */

/** Brings it up to what's hosted, for the countries chosen: whether all of it could be had. */
export const boardFiles =
  ({
    db,
    theirs,
    words,
    send,
  }: {
    db: AppDb;
    /** The countries they can work in, by code, which may be all of the EU. */
    theirs: () => Promise<readonly string[]>;
    /** Their profile's words, which say what packs of words to have. */
    words: () => Promise<ReadonlySet<string>>;
    send?: typeof fetch;
  }) =>
  async (chosen: readonly string[]): Promise<boolean> => {
    await refreshBoard(db, [], send);
    if (chosen.length === 0) {
      await db.shelves.clear();
      return true;
    }
    // Of every country's jobs, the ones where they can work come first.
    const first = chosen.includes(EVERYWHERE)
      ? (await theirs()).flatMap((one) => (one === 'EU' ? [...(partNamed(one) ?? [])] : [one]))
      : chosen.filter((place) => place !== NOWHERE_SAID);
    const out = new Set(leftOutOf(chosen));
    const countries = first.filter((country) => !out.has(country));
    return refreshShelves(db, { countries, words: await words() }, send);
  };
