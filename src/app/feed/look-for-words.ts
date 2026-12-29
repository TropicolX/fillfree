import { companyAsked } from '../../jobs/company-asked';
import { figure } from '../../lib/written-in';

/*
 * The words where a search may name a company fillfree doesn't know, and it can be looked for
 * (DESIGN 7, "A company by its name").
 */

/** How looking for a company stands: it can be, it's under way, or why nothing came of it. */
export interface LookingFor {
  name: string;
  is: 'offered' | 'looking' | 'not-found' | 'no-answer' | 'unkept';
}

/** The most words a company's name is taken to have: more is a sentence. */
const LONGEST_NAME = 4;

/** What's typed after the last "at", as in "purser at Kelpline". */
const AFTER_AT = /^(?:.*\s)?at\s+(\S.*)$/iu;

/**
 * The company a role's words may name, as it's written, by how many jobs they find by themselves.
 * Where they find none it's all of them, or what's after "at". Where they find a few, only one word
 * is as likely a name: more of them are a job's title.
 */
export function companyTyped(role: string, found: number): string | undefined {
  const typed = role.trim().replace(/\s+/gu, ' ');
  const afterAt = AFTER_AT.exec(typed)?.[1];
  const name = afterAt ?? typed;
  const words = name.split(' ');
  if (words.length > LONGEST_NAME || companyAsked(name) === '') return undefined;
  if (found > 0 && afterAt === undefined && words.length > 1) return undefined;
  if (/\p{Lu}/u.test(name)) return name;
  return words.map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`).join(' ');
}

/** What's said of looking for it, with the press beside it. */
export function lookWords({ name, is }: LookingFor): string {
  if (is === 'looking') return `Looking for ${name} on the job boards…`;
  if (is === 'not-found') return `fillfree couldn’t find ${name} on the job boards it reads.`;
  return `If ${name} is a company, fillfree can look for its jobs.`;
}

/** What to do where it isn't found. */
export const ADD_BY_ADDRESS = 'If you know its page on one of them, you can add that in Settings.';

/** What's said once it's found, with how many jobs it has open. */
export const foundWords = (name: string, open: number): string =>
  open === 0
    ? `${name} added to your feed.`
    : `${name} added. Its ${open === 1 ? 'one open job is' : `${figure(open)} open jobs are`} in your list.`;
