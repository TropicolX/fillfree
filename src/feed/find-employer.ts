import type { Listed } from '../boards/listed';
import { listedOn } from '../boards/lookup';
import { companyAsked } from '../jobs/company-asked';
import { Employer, type FeedBoard } from './employer-board';

/*
 * An employer found on the job boards by its name alone (DESIGN 7, "A company by its name"), for
 * someone who names a company fillfree doesn't know. A board has an employer under a name of its
 * own, so what that's likely to be is asked for: always made of all of its words, as one that's
 * part of them is often another company's.
 */

/** How long a board has to answer, in milliseconds: the longest lists are megabytes. */
const WAIT = 20_000;

/** The names a company of these words may have on each board, the likeliest first. */
const NAMES: Readonly<Record<FeedBoard, (words: readonly string[]) => string[]>> = {
  greenhouse: (words) => [words.join(''), `${words.join('')}inc`],
  lever: (words) => [words.join(''), words.join('-')],
  ashby: (words) => [words.join(''), words.join('-'), words.join(' ')],
  workable: (words) => [words.join(''), words.join('-')],
  recruitee: (words) => [words.join('')],
  teamtailor: (words) => [words.join('')],
  personio: (words) => [words.join(''), words.join('-')],
};

/** An employer there is, with the jobs it has open. */
interface Found {
  employer: Employer;
  jobs: readonly Listed[];
}

/** What came of looking: `no-answer` is where none of the boards could be asked. */
export type LookedFor = ({ is: 'found' } & Found) | { is: 'not-found' } | { is: 'no-answer' };

/**
 * Looks for a company on every board the feed reads, all at once, and asks each for one name after
 * another until one of them has jobs. Where more than one board has it, it's the one with the most:
 * an employer that has moved to another board often leaves an empty one behind.
 */
export async function findEmployer(
  company: string,
  send: typeof fetch = fetch,
): Promise<LookedFor> {
  // An apostrophe joins what it's between: "Harbour's" is one word on a board, "harbours".
  const asked = companyAsked(company.replace(/['’]/g, ''));
  if (asked === '') return { is: 'not-found' };
  const words = asked.split(' ');
  let answers = 0;
  let requests = 0;
  const asking: typeof fetch = async (input, init) => {
    requests += 1;
    const answer = await send(input, init);
    answers += 1;
    return answer;
  };
  const lookOn = async (board: FeedBoard, eu = false): Promise<Found[]> => {
    const found: Found[] = [];
    for (const name of new Set(NAMES[board](words))) {
      const employer = Employer.safeParse({ board, name, company }).data;
      if (employer === undefined) continue;
      const jobs = await listedOn(board, name, asking, eu, WAIT);
      if (jobs === undefined) continue;
      const isInEu = eu || jobs.some((job) => job.eu === true);
      found.push({ employer: isInEu ? { ...employer, eu: true } : employer, jobs });
      if (jobs.length > 0) break;
    }
    return found;
  };
  const boards = Employer.shape.board.options;
  const found = await Promise.all([...boards.map((board) => lookOn(board)), lookOn('lever', true)]);
  const [most] = found.flat().sort((one, other) => other.jobs.length - one.jobs.length);
  if (most !== undefined) return { is: 'found', ...most };
  return { is: requests > 0 && answers === 0 ? 'no-answer' : 'not-found' };
}
