import { describe, expect, it } from 'vitest';
import type { Contact } from '../../tracker/record';
import { shortDay } from '../short-day';
import { askFor, quietWords } from './gone-quiet';
import { peopleSearches } from './people-search';

const AMA: Contact = { id: 'c1', name: 'Ama Mensah', email: 'ama.mensah@northwind.example' };
const KOFI: Contact = {
  id: 'c2',
  name: 'Kofi Boateng',
  link: 'https://www.linkedin.com/in/kofi-boateng-example/?trk=search',
};
/** Known by a page of the company's own, and a phone. */
const LINA: Contact = { id: 'c3', name: 'Lina Holm', link: 'https://northwind.example/team/lina' };

describe('an application gone quiet, on its page', () => {
  it('says who there’s been no word from, and since when', () => {
    const now = new Date(2026, 11, 25, 9).getTime();
    const since = new Date(2026, 11, 2, 15).getTime();
    expect(quietWords('Northwind Freight', since, now)).toBe(
      `Nothing from Northwind Freight since ${shortDay(since, now)}.`,
    );
    expect(quietWords(undefined, since, now)).toBe(
      `Nothing from them since ${shortDay(since, now)}.`,
    );
  });

  it('asks the first with an email, else the first on LinkedIn, at their own page, else searches for a recruiter there', () => {
    const onLinkedIn = {
      words: 'Message Kofi Boateng on LinkedIn',
      href: 'https://www.linkedin.com/in/kofi-boateng-example/',
    };
    expect(askFor([LINA, KOFI, AMA], 'Northwind Freight', true)).toEqual({ to: AMA });
    expect(askFor([LINA, KOFI], 'Northwind Freight', true)).toEqual(onLinkedIn);
    // Where no note can be written from here, their email is no way to ask.
    expect(askFor([AMA, KOFI], 'Northwind Freight', false)).toEqual(onLinkedIn);
    expect(askFor([LINA], 'Northwind Freight', true)).toEqual({
      words: 'Find a recruiter on LinkedIn',
      href: peopleSearches('Northwind Freight').linkedin,
    });
  });

  it('has no one to ask with no one reachable and no company', () => {
    expect(askFor([LINA], undefined, true)).toBeUndefined();
  });
});
