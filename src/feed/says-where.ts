import { countriesIn } from '../bank/standing';
import { namesState } from '../bank/states';

/*
 * Whether a source's free words say where a job is, for the sources that write it in a title or
 * a post (Hacker News): cautious, as a stack, a seniority or a stage is never a place.
 * A town alone isn't told from a word, so it isn't taken: the job shows with no place,
 * and a match missed only shows it twice.
 */

/** A way of working, which says where a job is as a place does. */
const WORK_MODE = /\b(remote|hybrid|on-?site|in[- ]person|in office)\b/i;

/** Whether one part says where on its own: a way of working, a country or a US state. */
const saysWhereAlone = (words: string): boolean =>
  WORK_MODE.test(words) || countriesIn(words).length > 0 || namesState(words);

/**
 * Whether words say where: some part of them, between commas or slashes, does on its own. A list
 * of anything else, a stack ("Kelpscript/Driftkit") or languages ("Brine, Tidewasm"), isn't a place, and
 * neither is a list of towns alone ("SF, NYC"), the cautious side.
 */
export const saysWhere = (words: string): boolean =>
  words.split(/[,/]/).some((part) => saysWhereAlone(part));
