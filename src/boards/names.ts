import { plain } from '../engine/fit';

/** Words in a company's name that are never in its board's: what kind of company it is. */
const KINDS = new Set(
  'inc llc ltd limited gmbh corp corporation co company the plc ag sa bv'.split(' '),
);

/**
 * The names an employer's board may have, guessed from the company's name as a listing writes
 * it: its words joined, hyphened, and its first word alone, most likely first. In one sample
 * these three found a board for 63% of companies. They're in
 * plain letters and digits; a name in another script gives none.
 */
export function boardNamesFor(company: string): string[] {
  // A board's name holds only plain letters, digits and hyphens: a guess with any other letter
  // in it is a request that can't find anything.
  const words = plain(company)
    .replace(/[^a-z0-9 ]/g, '')
    .split(' ')
    .filter((word) => word !== '' && !KINDS.has(word));
  const [first = ''] = words;
  const guesses = [words.join(''), words.join('-'), first];
  return guesses.filter((guess, index) => guess.length > 1 && guesses.indexOf(guess) === index);
}

/** Words that say nothing of which job a title is. */
const SMALL = new Set('remote the a an and of for to in at'.split(' '));

/** A title as the words that tell it apart, in one order: no brackets, no small words. */
const wordsOf = (title: string) =>
  [
    ...new Set(
      plain(title.replace(/\(.*?\)/g, ' '))
        .split(' ')
        .filter((word) => word !== '' && !SMALL.has(word)),
    ),
  ]
    .sort()
    .join(' ');

/**
 * Which of a board's titles are a listing's job, by their places in the list: the ones with the
 * same words, whatever their order, their brackets or their "remote". Nothing looser: "Senior
 * Fleet Planner" isn't "Fleet Planner", and a board that answers to a company's name and holds
 * no such title isn't proof of anything (another company has the name, or the job has closed;
 * a sample found one such board in 36). Often more than one: an employer lists one title a
 * place.
 */
export function titlesAmong(title: string, titles: readonly string[]): number[] {
  const wanted = wordsOf(title);
  return wanted === ''
    ? []
    : titles.flatMap((each, index) => (wordsOf(each) === wanted ? [index] : []));
}

/** Endings an employer's board name may add to the company's name, and still be the company's. */
const ENDINGS = /^(?:careers?|jobs?|hiring|hq|inc|team|app|io|\d+)?$/;

/**
 * Whether a board's name is the company's: a name its board is guessed by (`boardNamesFor`),
 * alone or with one of a few endings ("northwind-careers" for Northwind Freight). Nothing looser:
 * a board whose name only starts with the company's word is another company's as often as not
 * ("metabolic-labs" isn't Meta's), and the wrong job is worse than none.
 */
export const boardNamedFor = (board: string, company: string): boolean =>
  boardNamesFor(company).some((name) => isNamed(board, name));

/**
 * The same, by the company's whole name and not its first word alone: for words that may not be a
 * company's, as "Northwind Analyst" isn't Northwind Freight's name for its board, `northwind`.
 */
export function boardNamedWhole(board: string, company: string): boolean {
  const [whole] = boardNamesFor(company);
  return whole !== undefined && isNamed(board, whole);
}

/** Whether a board's name is this one, a hyphen or a few endings aside. */
function isNamed(board: string, name: string): boolean {
  const letters = board.toLowerCase().replace(/[^a-z0-9]/g, '');
  const joined = name.replace(/-/g, '');
  return (
    joined.length >= 3 && letters.startsWith(joined) && ENDINGS.test(letters.slice(joined.length))
  );
}
