import type { KeptInterview } from '../../calendars/kept-interviews';
import { LONGEST, type Start } from '../applications/add-application';
import { timeWords } from '../applications/interview-words';

/*
 * What an interview's title says of the application it's for (DESIGN 7, "What's next leads:
 * Interviews and an application"), to start "Add an application" with: its company, and its job
 * where it names both. A guess, by the ways people write these, so it only ever fills a field
 * they can change.
 */

/** Words that say it's an interview, and which kind, never whose or for what. */
const KIND =
  /(?<![\p{L}\p{N}])(?:(?:phone|video|virtual|online|onsite|on-site|in-person|first|second|third|final|initial|introductory|intro|technical|panel|recruiter)\s+)*(?:interviews?|screening|screen|assessment|panel|onsite|on-site|call|chat)(?![\p{L}\p{N}])/giu;

/** What stands between a title's parts: a hyphen only with spaces around it, as names have them. */
const BETWEEN = /[,:;|/–—·()[\]]|\s-(?=\s|$)|^-\s/u;

/** "at Brightwater Ports", "with Brightwater Ports", at a part's end. */
const WITH = /^(.*?)(?:^|\s)(?:with|at|@)\s+(.+)$/iu;
/** "for Deck Officer", "for the Deck Officer role", at a part's end. */
const FOR = /^(.*?)(?:^|\s)for\s+(?:the\s+)?(.+?)(?:\s+(?:role|position|job))?$/iu;

export interface FromTitle {
  title?: string;
  company?: string;
}

/** The company and the job an event's title names, as far as it can be told. */
export function fromTitle(words: string): FromTitle {
  let withWhom: string | undefined;
  let forWhat: string | undefined;
  /** A part's own words, beside a word for an interview or not. */
  const beside: string[] = [];
  const plain: string[] = [];
  for (const part of words.split(BETWEEN)) {
    const [, before = part, whom] = WITH.exec(part.trim()) ?? [];
    const [, rest = before, what] = FOR.exec(before.trim()) ?? [];
    withWhom ??= whom?.trim();
    forWhat ??= what?.trim();
    const own = rest.replace(KIND, ' ').replace(/\s+/gu, ' ').trim();
    if (own === '') continue;
    // "Deck Officer at Brightwater Ports": what's before the company is the job.
    if (whom !== undefined) {
      forWhat ??= own;
      continue;
    }
    (own === rest.trim() ? plain : beside).push(own);
  }
  // Its own part names the company before a word beside "interview" does, and before who it's
  // with, who may be a person; of two such parts the job comes first.
  const company = plain.at(-1) ?? withWhom ?? (forWhat === undefined ? beside.pop() : undefined);
  const title = forWhat ?? beside[0] ?? (plain.length > 1 ? plain[0] : undefined);
  return {
    ...(title === undefined ? {} : { title: title.slice(0, LONGEST.title) }),
    ...(company === undefined ? {} : { company: company.slice(0, LONGEST.company) }),
  };
}

/** What "Add an application" starts with for an interview on none: at Interviewing, for its day. */
export const startFrom = (
  { title, start, end }: Pick<KeptInterview, 'title' | 'start' | 'end'>,
  now: number,
): Start => ({
  lead: `For the interview on ${timeWords(start, end, now)}.`,
  stage: 'interviewing',
  ...fromTitle(title),
});
