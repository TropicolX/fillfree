import { z } from 'zod';
import type { Where } from './job';

/*
 * The job board's files, one for each place its jobs are in: a country by its code, a part of the
 * world by its name (`Region`), or nowhere said. A job in several is in the file of each, so
 * someone who chooses a country has all of its jobs from one file.
 */

/** The place of the jobs whose employer says nowhere they are. */
export const NOWHERE_SAID = 'unsaid';

/** The places whose files a job is in. */
export function placesOf({ countries, regions }: Where): string[] {
  const places = [...countries, ...regions];
  return places.length === 0 ? [NOWHERE_SAID] : places;
}

/** What there is to fetch: the one file whose name stays the same. */
export const BoardIndex = z.object({
  /** When these were written, in milliseconds. */
  at: z.number(),
  /** How many jobs there are, one in several places counted once. */
  jobs: z.number(),
  places: z.record(
    z.string(),
    z.object({
      /** How many jobs it has. */
      jobs: z.number(),
      /** The name of its file, and of the one with its changes since, where there are any. */
      file: z.string(),
      changes: z.string().optional(),
    }),
  ),
});
export type BoardIndex = z.infer<typeof BoardIndex>;
