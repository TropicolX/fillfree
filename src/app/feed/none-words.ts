import type { CompanyNamed, PageOf } from '../../job-board/job-list';
import { placesWords } from './board-places';
import { elsewhereWords, hasOpen } from './jobs-count';
import { asksWhere, lookWords, type LookingFor, whereWords } from './look-for-words';

/** What was found in place of none. */
export interface NoneOf extends Pick<PageOf, 'elsewhere'> {
  /** Where they look, as the head says it. */
  places: readonly string[];
  /** Whether anything's asked for, and whether the search is one they saved. */
  isSearch: boolean;
  isSaved?: boolean;
  /** The company they named, with the jobs it has, or its name where its job board is empty. */
  company?: PageOf['company'] | undefined;
  emptyBoard?: string | undefined;
  /** The one they may have named that fillfree doesn't know. */
  looking?: LookingFor | undefined;
}

/** What's said of a company whose job board has nothing now. */
export const isEmptyNow = (company: string): string =>
  `${company} has nothing on its job board right now`;

/** What a search that finds nothing says. */
const NOTHING_FOUND = 'No jobs match this search.';

/** How many jobs a company has, where the rest of the search rules out each of them. */
const noneMatch = (company: CompanyNamed): string =>
  `${hasOpen(company)}, and ${company.count === 1 ? 'it doesn’t' : 'none'} match the rest of your search`;

/** What's said over others' jobs, of the company that's called what was typed. */
export const ofCompany = (company: CompanyNamed): string =>
  company.foundAt === undefined ? noneMatch(company) : hasOpen(company);

/**
 * That nothing matches, and what to try, or that the company they named has jobs that don't match
 * the rest, or has none at all, or can be looked for; or that nothing does in their countries, and how
 * many do in others. `said` is what's read out of it.
 */
export function noneFound({
  places,
  isSearch,
  isSaved,
  elsewhere,
  company,
  emptyBoard,
  looking,
}: NoneOf): {
  title: string;
  says: string;
  said: string;
} {
  const whole = (title: string, says: string) => ({ title, says, said: `${title} ${says}` });
  if (elsewhere === 0 && company !== undefined) {
    return whole(NOTHING_FOUND, `${noneMatch(company)}.`);
  }
  if (elsewhere === 0 && emptyBoard !== undefined) {
    const shows = isSaved === true ? ', and your saved search shows' : '. Save this search to see';
    return whole(
      `${isEmptyNow(emptyBoard)}.`,
      `fillfree keeps looking${shows} when it has something.`,
    );
  }
  if (elsewhere === 0 && looking !== undefined) {
    const where = asksWhere(looking)
      ? whole(lookWords(looking), whereWords(looking))
      : whole(NOTHING_FOUND, lookWords(looking));
    // A no from their browser is said by itself, where it's shown.
    return looking.is === 'refused' ? { ...where, said: '' } : where;
  }
  if (elsewhere === 0) {
    const says = 'Try fewer words, or fewer filters.';
    return { title: NOTHING_FOUND, says, said: NOTHING_FOUND };
  }
  const here = places.length === 1 ? placesWords(places) : 'your countries';
  return isSearch
    ? whole(
        `No jobs in ${here} match this search.`,
        `${elsewhereWords(elsewhere)} ${elsewhere === 1 ? 'does' : 'do'}.`,
      )
    : whole(
        `No jobs in ${here} right now.`,
        `There ${elsewhere === 1 ? 'is' : 'are'} ${elsewhereWords(elsewhere)}.`,
      );
}
