import { z } from 'zod';
import { plainWords } from '../../src/feed/plain-words';
import type { OnBoard } from './collect';

/*
 * What an employer is called. An address has only its board's name for it, "northwind-1", and each
 * board says the real one somewhere: Greenhouse on every job and Workable once, in the list that's
 * read anyway, and Ashby and Lever only in the title of the employer's page.
 */

/** The start of a list, where it says whose it is. */
const Whose = z.object({
  name: z.string().nullish(),
  jobs: z.array(z.object({ company_name: z.string().nullish() })).nullish(),
});

/**
 * A name as an employer typed it, without what it adds for itself after a dash: "Northwind -
 * Careers". None where that leaves nothing, or no name anyone has.
 */
function cleaned(name: string): string | undefined {
  const [first = ''] = name.trim().split(/\s+[-–—|]\s+/);
  return first === '' || first.length > 100 ? undefined : first;
}

/** What an employer is called in its board's list, on the boards that say. */
export function namedInList(board: OnBoard['board'], data: unknown): string | undefined {
  if (board !== 'greenhouse' && board !== 'workable') return undefined;
  const { name, jobs } = Whose.safeParse(data).data ?? {};
  return cleaned((board === 'workable' ? name : jobs?.[0]?.company_name) ?? '');
}

/** The page whose title names an employer, on the boards whose list doesn't. */
export function pageNaming({ board, name, eu }: OnBoard): string | undefined {
  if (board === 'ashby') return `https://jobs.ashbyhq.com/${encodeURIComponent(name)}`;
  if (board !== 'lever') return undefined;
  return `https://jobs${eu === true ? '.eu' : ''}.lever.co/${encodeURIComponent(name)}`;
}

/** What that page calls it: Ashby's title is "Northwind Jobs", and Lever's "Northwind". */
export function namedOnPage(board: OnBoard['board'], page: string): string | undefined {
  const title = plainWords(/<title[^>]*>([^<]*)</i.exec(page)?.[1] ?? '');
  return cleaned(board === 'ashby' ? title.replace(/\s*\bJobs$/, '') : title);
}
