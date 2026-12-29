import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { companyAsked } from '../../jobs/company-asked';
import { figure } from '../../lib/written-in';

/*
 * The words where a search may name a company fillfree doesn't know, and it can be looked for
 * (DESIGN 7, "A company by its name").
 */

/**
 * How looking for a company stands: it can be, it's under way, or why nothing came of it. A site of
 * its own can be `unread`, or the browser wasn't let ask for it (`unasked`), or they said no there
 * (`refused`).
 */
export interface LookingFor {
  name: string;
  is:
    'offered' | 'looking' | 'not-found' | 'no-answer' | 'unkept' | 'unread' | 'unasked' | 'refused';
  /** Where they pointed to, once they have: a page of its own site, or its page on a job board. */
  on?: { site: string; address: string } | { board: string };
}

/** Whether to ask where it is: its name alone wasn't enough. */
export const asksWhere = ({ is, on }: LookingFor): boolean =>
  is === 'not-found' || on !== undefined;

/** The most words a company's name is taken to have: more is a sentence. */
const LONGEST_NAME = 4;

/** What's typed after the last "at", as in "purser at Kelpline". */
const AT = /^(.*\s)?at\s+(\S.*)$/iu;

/**
 * The company a role's words may name, as it's written, by how many jobs they find by themselves.
 * Where they find none it's all of them, or what's after "at". Where they find a few, only one word
 * is as likely a name: more of them are a job's title.
 */
export function companyTyped(role: string, found: number): string | undefined {
  const typed = role.trim().replace(/\s+/gu, ' ');
  const afterAt = AT.exec(typed)?.[2];
  const name = afterAt ?? typed;
  const words = name.split(' ');
  if (words.length > LONGEST_NAME || companyAsked(name) === '') return undefined;
  if (found > 0 && afterAt === undefined && words.length > 1) return undefined;
  if (/\p{Lu}/u.test(name)) return name;
  return words.map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`).join(' ');
}

/** The same role at a company by the name it's kept by: "purser at Kelpline" at KLP. */
export const roleAt = (role: string, company: string): string =>
  `${AT.exec(role)?.[1] ?? ''}at ${company}`;

/** What's said of looking for it, with the press beside it. */
export function lookWords({ name, is, on }: LookingFor): string {
  if (on === undefined) {
    if (is === 'looking') return `Looking for ${name} on the job boards…`;
    if (is === 'not-found') return `fillfree couldn’t find ${name} on the job boards it reads.`;
    return `If ${name} is a company, fillfree can look for its jobs.`;
  }
  const at = 'site' in on ? on.site : on.board;
  if (is === 'looking') return `Looking on ${at}…`;
  if (is === 'refused') return `You didn’t allow ${at}, so fillfree hasn’t looked there.`;
  if (is !== 'not-found') return `fillfree hasn’t found ${name} yet.`;
  return 'site' in on
    ? `${at} doesn’t lead to a job board fillfree reads.`
    : `${at} has no employer at that address.`;
}

/** What's said under that, once it's asked where it is. */
export function whereWords({ is, on }: LookingFor): string {
  if (is === 'refused') return 'To look there, try again and say yes when your browser asks.';
  if (is === 'looking') return 'This takes a few seconds.';
  if (is === 'not-found' && on !== undefined) {
    return 'site' in on
      ? 'Its jobs may be on the site itself. You can also try another page of it.'
      : 'Check it, then try again.';
  }
  return 'Its own site may lead to its jobs. Paste the address, and fillfree will look there.';
}

/** Where what's pasted isn't an address of its own. */
export const NOT_A_SITE =
  'That isn’t a company’s website. Paste its address as your browser shows it.';

/** Why a look came to nothing, where it wasn't that there's no such company. */
export function lookFailure({ is }: LookingFor): ErrorEntry | undefined {
  if (is === 'no-answer') return ERRORS.companyUnasked;
  if (is === 'unkept') return ERRORS.companyUnkept;
  if (is === 'unread') return ERRORS.companySiteUnread;
  return is === 'unasked' ? ERRORS.siteUnasked : undefined;
}

/** What's said once it's found, with how many jobs it has open. */
export const foundWords = (name: string, open: number): string =>
  open === 0
    ? `${name} added to your feed.`
    : `${name} added. Its ${open === 1 ? 'one open job is' : `${figure(open)} open jobs are`} in your list.`;
