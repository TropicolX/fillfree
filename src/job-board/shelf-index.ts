import { z } from 'zod';
import { TABLE } from './table';

/*
 * What there is to fetch of the board's jobs (`shelves.ts`), and by what names. The index's own name
 * stays the same, and the rest are named by what's in them, so nobody fetches the same one twice.
 */

/** The folder this layout's files are in, so the next layout's can be beside them. */
export const SHELF_FILES = String(TABLE);
export const SHELF_INDEX = 'index.json';

/** Some of a shelf's jobs, as they were written one day. */
const Part = z.object({
  /** What its files are named by: `tableFile` and `packFile`. */
  name: z.string(),
  /** The day it was written, "2027-03-01", as one day's are written again until the next. */
  day: z.string(),
  /** How many jobs its table has, any that are gone since with them. */
  jobs: z.number(),
  /** How many packs its index of words is in. */
  packs: z.number(),
});
export type Part = z.infer<typeof Part>;

export const Shelf = z.object({
  /** How many jobs there are on it. */
  jobs: z.number(),
  /** The one or two it was last written whole in, the biggest first, then one for each day since. */
  parts: z.array(Part),
  /**
   * How many it was written whole in, where that's more than one: the second then has the newest of
   * those, so someone new has some jobs to look at before the big one has come.
   */
  whole: z.number().optional(),
  /** The file that says which of each part's jobs are gone since (`GoneFile`), where any are. */
  gone: z.string().optional(),
});
export type Shelf = z.infer<typeof Shelf>;

export const ShelfIndex = z.object({
  /** When these were written, in milliseconds. */
  at: z.number(),
  /** How many jobs there are in all. */
  jobs: z.number(),
  shelves: z.record(z.string(), Shelf),
  /** How many are in each place (`placesOf`), one in several counted in each. */
  places: z.record(z.string(), z.number()),
  /** The file of the companies that have nothing open (`NoneOpen`), where any are known. */
  none: z.string().optional(),
});
export type ShelfIndex = z.infer<typeof ShelfIndex>;

/**
 * For each of a shelf's parts, from the first, the places in its table of the jobs that are gone
 * since. There's none for a part that was written with this.
 */
export const GoneFile = z.array(z.array(z.number()));

export const tableFile = (name: string): string => `${name}.json.gz`;
/** The folder of a part's packs of words, each as its bytes are. */
export const packsFolder = (name: string): string => `words/${name}`;
export const packFile = (name: string, pack: number): string =>
  `${packsFolder(name)}/${String(pack)}.bin`;
