import { linkedInPersonAddress } from '../../page/person/linkedin-person';
import type { Contact } from '../../tracker/record';
import { shortDay } from '../short-day';
import { peopleSearches } from './people-search';

/* An application gone quiet, on its page (DESIGN 7, "What's next leads"): its words, and who to ask. */

/** Someone on it with an email to write to. */
export type Emailed = Contact & { email: string };

const isEmailed = (contact: Contact): contact is Emailed => contact.email !== undefined;

/** Asking them for word: a note from here, or LinkedIn, at someone's own page or a search. */
export type Ask = { to: Emailed } | { words: string; href: string };

/** "Nothing from Northwind Freight since Dec 2.", or "from them" where it has no company. */
export const quietWords = (company: string | undefined, since: number, now: number) =>
  `Nothing from ${company ?? 'them'} since ${shortDay(since, now)}.`;

/**
 * Who to ask: the first of its contacts with an email, where a note can be written from here; else
 * the first with a page on LinkedIn, as one added from there has no email; else its company's
 * recruiters, searched for on LinkedIn. Nothing with no one and no company.
 */
export function askFor(
  contacts: readonly Contact[],
  company: string | undefined,
  canWrite: boolean,
): Ask | undefined {
  const to = canWrite ? contacts.find(isEmailed) : undefined;
  if (to !== undefined) return { to };
  for (const { name, link } of contacts) {
    const href = link === undefined ? undefined : linkedInPersonAddress(link);
    if (href !== undefined) return { words: `Message ${name} on LinkedIn`, href };
  }
  if (company === undefined) return undefined;
  return { words: 'Find a recruiter on LinkedIn', href: peopleSearches(company).linkedin };
}
