import { z } from 'zod';
import { shortCountryName } from '../bank/standing';
import type { SettingsRepository } from '../storage/settings';
import type { Job } from './job';
import {
  finder,
  languageWords,
  payWords,
  searchFrom,
  searchQuery,
  type JobSearch,
  type Level,
  type Moving,
  type Posted,
} from './search';

/*
 * The searches the person saved on the Jobs page (SPEC 4.3), kept as a setting, so they're in the
 * export and deleted with everything else. Each is a name and the search as its address writes
 * it, read back as the address is, so one saved before a filter changed keeps what still reads.
 */

/** The most kept: past this, one is removed to save another. */
export const MOST_SAVED = 20;

/** The longest a name is kept. */
export const LONGEST_NAME = 80;

export const SavedSearch = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(LONGEST_NAME),
  /**
   * The search as its address writes it: "role=designer&work=remote". Its three kinds of words are
   * cut to 200 each as they're read, and a word's character is at most 9 written, so it fits.
   */
  query: z.string().max(6_000),
});
export type SavedSearch = z.infer<typeof SavedSearch>;

/** The searches as kept, in the order they were saved. */
export const SavedSearches = z.array(SavedSearch).max(MOST_SAVED);

/**
 * A search as it's kept, and compared: as its address reads it back, trimmed and cut, so what's
 * typed ("pilot ") and what a reload reads ("pilot") are one search, and two that find the same
 * jobs write the same.
 */
export const queryOf = (search: JobSearch): string =>
  searchQuery(searchFrom(searchQuery(search))).toString();

/** The search a saved one holds. */
export const searchOf = (saved: SavedSearch): JobSearch =>
  searchFrom(new URLSearchParams(saved.query));

/** The saved search that's this search, if it's saved. */
export const savedAs = (
  saved: readonly SavedSearch[],
  search: JobSearch,
): SavedSearch | undefined => {
  const query = queryOf(search);
  return saved.find((each) => each.query === query);
};

const WORK_WORDS = { remote: 'remote', hybrid: 'hybrid', onsite: 'on site' } as const;

const LEVEL_WORDS: Record<Level, string> = {
  intern: 'intern',
  graduate: 'new graduate',
  junior: 'junior',
  mid: 'mid-level',
  senior: 'senior',
  lead: 'lead',
  director: 'director',
};

const MOVING_WORDS: Record<Moving, string> = {
  sponsors: 'sponsors a visa',
  could: 'could sponsor a visa',
  helps: 'helps with moving',
  either: 'visa or moving',
  'not-ruled-out': 'visa not ruled out',
};

const POSTED_WORDS: Record<Posted, string> = {
  day: 'past day',
  '3-days': 'past 3 days',
  week: 'past week',
  month: 'past month',
};

/**
 * A name for a search, from what it asks for, in the order the page asks it: "Designer, London,
 * remote, senior". Each part is said once, and a long one is cut after a whole word.
 */
export function nameFor(search: JobSearch): string {
  const pay = payWords(search);
  const parts = [
    search.role?.trim(),
    search.where?.trim(),
    search.from === undefined
      ? search.work && WORK_WORDS[search.work]
      : `remote from ${shortCountryName(search.from)}`,
    ...(search.levels ?? []).map((level) => LEVEL_WORDS[level]),
    search.moving === undefined ? undefined : MOVING_WORDS[search.moving],
    search.languages && languageWords(search.languages).replace('Only', 'only'),
    pay === undefined ? undefined : pay.charAt(0).toLowerCase() + pay.slice(1),
    search.posted === undefined ? undefined : POSTED_WORDS[search.posted],
    search.foundOn === undefined ? undefined : `on ${search.foundOn}`,
  ].filter((part): part is string => part !== undefined && part !== '');
  const said = new Set<string>();
  const once = parts.filter((part) => {
    const key = part.toLowerCase();
    if (said.has(key)) return false;
    said.add(key);
    return true;
  });
  const joined = once.join(', ');
  const name = joined.charAt(0).toUpperCase() + joined.slice(1);
  if (name.length <= LONGEST_NAME) return name;
  // Cut at the last whole word that fits, not in the middle of one.
  const fits = name.slice(0, LONGEST_NAME + 1);
  const end = fits.lastIndexOf(' ');
  return (end > 0 ? fits.slice(0, end) : name.slice(0, LONGEST_NAME)).replace(/,$/, '');
}

/**
 * How many jobs a saved search finds that came since the person last looked, as of a moment for
 * "Posted".
 */
export function newFor(
  saved: SavedSearch,
  jobs: readonly Job[],
  isNew: (job: Job) => boolean,
  now: number,
): number {
  const fits = finder(searchOf(saved), now);
  return jobs.filter((job) => isNew(job) && fits(job)).length;
}

/** Where the saved searches are kept. */
type Kept = Pick<SettingsRepository, 'update'>;

/**
 * Why a search wasn't saved: as many are saved as are kept, one has its name already, its name has
 * no words, or it asks for nothing.
 */
export type NotSaved = 'full' | 'name-taken' | 'no-name' | 'no-search';

/**
 * Saves a search under a name, after those saved already, and gives it as saved; or why it
 * wasn't. A search saved already isn't saved twice: it's given as it was saved.
 */
export async function saveSearch(
  settings: Kept,
  name: string,
  search: JobSearch,
): Promise<SavedSearch | NotSaved> {
  const query = queryOf(search);
  const named = name.trim().slice(0, LONGEST_NAME).trim();
  if (named === '') return 'no-name';
  // A search asking for nothing would be the one in use on the bare page.
  if (query === '') return 'no-search';
  let result = 'full' as SavedSearch | NotSaved;
  await settings.update('savedSearches', (saved) => {
    const already = saved.find((each) => each.query === query);
    if (already !== undefined) {
      result = already;
      return saved;
    }
    if (saved.length >= MOST_SAVED) {
      result = 'full';
      return saved;
    }
    if (saved.some((each) => each.name.toLowerCase() === named.toLowerCase())) {
      result = 'name-taken';
      return saved;
    }
    const kept = { id: crypto.randomUUID(), name: named, query };
    result = kept;
    return [...saved, kept];
  });
  return result;
}

/** Removes a saved search, and gives where it was, for "Undo"; nothing where it's gone already. */
export async function removeSearch(settings: Kept, id: string): Promise<number | undefined> {
  let at: number | undefined;
  await settings.update('savedSearches', (saved) => {
    const index = saved.findIndex((each) => each.id === id);
    if (index === -1) return saved;
    at = index;
    return saved.filter((each) => each.id !== id);
  });
  return at;
}

/**
 * Why a removed search wasn't put back: the same search is saved again, as many are saved as are
 * kept, or another has its name now.
 */
export type NotRestored = 'saved-again' | 'full' | 'name-taken';

/** Puts a removed search back where it was, as "Undo" does; or gives why it wasn't. */
export async function restoreSearch(
  settings: Kept,
  removed: SavedSearch,
  at: number,
): Promise<NotRestored | undefined> {
  let why: NotRestored | undefined;
  await settings.update('savedSearches', (saved) => {
    const name = removed.name.toLowerCase();
    if (saved.some((each) => each.id === removed.id || each.query === removed.query)) {
      why = 'saved-again';
    } else if (saved.length >= MOST_SAVED) {
      why = 'full';
    } else if (saved.some((each) => each.name.toLowerCase() === name)) {
      why = 'name-taken';
    } else {
      return [...saved.slice(0, at), removed, ...saved.slice(at)];
    }
    return saved;
  });
  return why;
}
