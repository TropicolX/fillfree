import { listedOn } from '../boards/lookup';
import { postingAt } from '../boards/posting';
import { Employer, type FeedBoard } from './employer-board';

/*
 * An employer added to the feed by its jobs page's address (SPEC 4.3: "company list
 * is editable"): the person pastes the page, as a board's name for an employer is in its address
 * and nowhere else they'd see it. The board is asked once that it answers there.
 */

const FEED_BOARDS = new Set<string>(['greenhouse', 'lever', 'ashby', 'workable']);

/** An employer's name in a board's address, as words: `northwind-freight` is "Northwind Freight". */
const shownName = (name: string) =>
  name
    .split(/[-_.]+/)
    .filter((word) => word !== '')
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(' ');

/** What an address gave: the employer, with how many jobs are open there, or why not. */
export type Added =
  | { is: 'employer'; employer: Employer; open: number }
  | { is: 'not-a-board' }
  | { is: 'no-answer' };

/**
 * The employer whose jobs page, or one of whose jobs, is at an address on Greenhouse, Lever,
 * Ashby or Workable, where its board answers there. A typed address with no scheme is read as
 * https.
 */
export async function employerAt(typed: string, send: typeof fetch = fetch): Promise<Added> {
  const words = typed.trim();
  const address = /^https?:\/\//i.test(words) ? words : `https://${words}`;
  const posting = postingAt(address);
  if (posting === undefined || !FEED_BOARDS.has(posting.board) || posting.company === undefined) {
    return { is: 'not-a-board' };
  }
  // Greenhouse's EU boards aren't measured, so the feed reads none.
  if (posting.eu === true && posting.board !== 'lever') return { is: 'not-a-board' };
  const board = posting.board as FeedBoard;
  const parsed = Employer.safeParse({
    board,
    name: posting.company,
    company: shownName(posting.company),
    ...(posting.eu === true ? { eu: true } : {}),
  });
  if (!parsed.success) return { is: 'not-a-board' };
  const listed = await listedOn(board, posting.company, send, posting.eu === true, 20_000);
  return listed === undefined
    ? { is: 'no-answer' }
    : { is: 'employer', employer: parsed.data, open: listed.length };
}
