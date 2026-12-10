import { z } from 'zod';
import type { SettingsRepository } from '../storage/settings';
import type { Job } from './job';
import { finder, searchFrom, searchQuery, type JobSearch, type Level, type Posted } from './search';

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
  /** The search as its address writes it: "role=designer&work=remote". */
  query: z.string().max(2_000),
});
export type SavedSearch = z.infer<typeof SavedSearch>;

/** The searches as kept, in the order they were saved. */
export const SavedSearches = z.array(SavedSearch).max(MOST_SAVED);

/** A search as it's kept, and compared: two that find the same jobs write the same. */
export const queryOf = (search: JobSearch): string => searchQuery(search).toString();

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

/** An amount as it's said: "$120,000", "£50,000". */
const amount = (atLeast: number, currency: string) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  }).format(atLeast);

/** What the pay filter asks for, in words: "$120,000+ a year", "Shows pay". */
export const payWords = ({ pay, showsPay }: JobSearch): string | undefined => {
  if (pay !== undefined) return `${amount(pay.atLeast, pay.currency)}+ a year`;
  return showsPay === true ? 'Shows pay' : undefined;
};

const WORK_WORDS = { remote: 'remote', hybrid: 'hybrid', onsite: 'on site' } as const;

const LEVEL_WORDS: Record<Level, string> = {
  intern: 'intern',
  junior: 'junior',
  mid: 'mid-level',
  senior: 'senior',
  lead: 'lead',
  director: 'director',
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
    search.work === undefined ? undefined : WORK_WORDS[search.work],
    search.level === undefined ? undefined : LEVEL_WORDS[search.level],
    pay === undefined ? undefined : pay.charAt(0).toLowerCase() + pay.slice(1),
    search.foundOn === undefined ? undefined : `on ${search.foundOn}`,
    search.posted === undefined ? undefined : POSTED_WORDS[search.posted],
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
  since: number,
  now: number,
): number {
  const fits = finder(searchOf(saved), now);
  return jobs.filter((job) => job.createdAt > since && fits(job)).length;
}

/** Where the saved searches are kept. */
type Kept = Pick<SettingsRepository, 'update'>;

/** Why a search wasn't saved: as many are saved as are kept, or one has its name already. */
export type NotSaved = 'full' | 'name-taken';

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
  const named = name.trim().slice(0, LONGEST_NAME);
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
 * Puts a removed search back where it was, as "Undo" does. Not where the same search was saved
 * again meanwhile, nor past the most kept.
 */
export async function restoreSearch(
  settings: Kept,
  removed: SavedSearch,
  at: number,
): Promise<void> {
  await settings.update('savedSearches', (saved) => {
    if (saved.length >= MOST_SAVED) return saved;
    if (saved.some((each) => each.id === removed.id || each.query === removed.query)) return saved;
    return [...saved.slice(0, at), removed, ...saved.slice(at)];
  });
}
