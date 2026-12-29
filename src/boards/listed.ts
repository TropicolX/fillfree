import { z } from 'zod';
import type { Facts } from '../jobs/facts';
import type { Markup } from './description';

/*
 * A job as a board lists it, and what every board's list is read with (`lookup.ts`).
 */

/**
 * A job as a board lists it: the board's own name for it, its title, where it is, and what else
 * the board says of it.
 */
export interface Listed extends Facts {
  job: string;
  title: string;
  place: string;
  /**
   * Every place it's posted at, each with its country where the board gives that apart, where the
   * list says more than `place` does.
   */
  places?: readonly string[];
  /** The codes of the countries those are in, where the list gives them. */
  countries?: readonly string[];
  /** The employer's offices it's filed under, where the list gives them: Greenhouse's, in full. */
  offices?: readonly string[];
  /**
   * Its posting's markup, where the board's list gives it with the job: Lever's, Ashby's,
   * Recruitee's, Teamtailor's and Personio's do, and Greenhouse's in full.
   */
  posting?: readonly Markup[];
  /** When the board last changed its posting, where the list says. */
  revised?: string;
  /** Whether its page is on the board's EU instance, where one list is for both: Greenhouse's. */
  eu?: true;
}

/** Markup a list gives, or none where it gives something else: never the job left out for it. */
export const MarkupPart = z.string().nullish().catch(undefined);

/** Pay in a board's own shape, or nothing where it's in another: never the job left out for it. */
export const PayParts = <T extends z.ZodRawShape>(shape: T) =>
  z.object(shape).nullish().catch(undefined);

/** A job's posting as a list gives it, where any piece has markup. */
export const postingOf = (pieces: readonly Markup[]): Pick<Listed, 'posting'> =>
  pieces.some(({ markup }) => markup.trim() !== '') ? { posting: pieces } : {};

/** A place a board gives in parts, as one line. */
export const line = (...parts: (string | null | undefined)[]) =>
  parts.filter((part) => typeof part === 'string' && part.trim() !== '').join(', ');

/** Every place a job is posted at, where that says more than its one line does. */
export const placesOf = (place: string, places: readonly string[]): Pick<Listed, 'places'> => {
  const each = [...new Set(places.filter((one) => one !== ''))];
  return each.length === 0 || (each.length === 1 && each[0] === place) ? {} : { places: each };
};

/**
 * The codes of the countries some places are in, each once, or nothing where any place's isn't
 * known: a job is never said to be in only some of its places.
 */
export const everyCode = (codes: readonly (string | undefined)[]): string[] | undefined => {
  const known = codes.filter((code) => code !== undefined);
  return known.length === 0 || known.length < codes.length ? undefined : [...new Set(known)];
};
