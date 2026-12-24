import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { companyKey } from '../../jobs/match';
import { logger } from '../../lib/logger';
import { linkedInPersonAddress, type PersonOnPage } from '../../page/person/linkedin-person';
import type { AppDb } from '../../storage/db';
import { MOST_CONTACTS } from '../../tracker/record';
import { RecordsRepository } from '../../tracker/records-repository';
import { live, type Live } from '../live';

/** An application someone can be added to, as the card lists it. */
export interface ToAddTo {
  id: string;
  /** "Deck Officer at Island Lines", or its title alone where it names no company. */
  named: string;
  company?: string;
  /** How many contacts it has. */
  contacts: number;
}

/** Someone who's a contact on an application already, as they're kept there. */
export interface KnownOn {
  id: string;
  /** The application's name, as the card lists one. */
  named: string;
  contactId: string;
  person: PersonOnPage;
}

/** What someone's page says from its address alone, before anything on it is read. */
export interface Beside {
  /** Where they're a contact, on the application last changed; none where they aren't one. */
  on?: KnownOn;
  /** The applications they can be added to: those they aren't on, with room for one more. */
  to: readonly ToAddTo[];
}

/** Who the LinkedIn page in a tab is of, and its own address, as `readPerson` answers. */
export interface PersonRead {
  person?: PersonOnPage;
  address: string;
}

/** Someone read from their page, to add. */
export interface PersonToAdd {
  person: PersonOnPage;
  address: string;
}

/**
 * The press's answer: the card, with the application chosen at first, nowhere to add them, or
 * what went wrong.
 */
export type Opened =
  | ({ is: 'card'; to: readonly ToAddTo[]; chosen: ToAddTo } & PersonToAdd)
  | { is: 'none' }
  | { is: 'failed'; error: ErrorEntry };

/** "Add them"'s answer, with the contact made. Where the application was gone, `gone` says so. */
export type Added =
  { is: 'added'; contactId: string } | { is: 'failed'; error: ErrorEntry; gone: boolean };

/** Adding someone whose LinkedIn page is open beside the panel to an application (SPEC 4.10). */
export interface AddingPeople {
  /** Whether they're a contact, and where they can be added, by their page's address alone. */
  beside: (address: string) => Promise<Beside>;
  /** Reads the page in a tab and the applications to choose from, at the person's press. */
  open: (tabId: number) => Promise<Opened>;
  /** Keeps them as a contact on the application chosen. */
  add: (to: ToAddTo, them: PersonToAdd) => Promise<Added>;
  /** Undo: takes the contact an add made off its application. Whether it's off. */
  takeOff: (id: string, contactId: string) => Promise<boolean>;
}

/** A contact's page as the card compares it: a LinkedIn profile by its own address. */
export const pageKey = (link: string) => (linkedInPersonAddress(link) ?? link).toLowerCase();

const WHO = 'Panel';

/**
 * What someone's page says from its address, kept read as the applications change: nothing until
 * first read, "unread" while it can't be before then, logged once as it starts failing.
 */
export function besideView(
  people: Pick<AddingPeople, 'beside'>,
  address: string,
): Live<Beside | 'unread' | undefined> {
  let failing = false;
  return live<Beside | 'unread' | undefined>(
    async () => {
      try {
        const beside = await people.beside(address);
        failing = false;
        return beside;
      } catch (error) {
        if (!failing) logger.warn(`${WHO}: whether someone’s a contact wasn’t read`, error);
        failing = true;
        throw error;
      }
    },
    undefined,
    { failed: { value: 'unread' } },
  );
}

/**
 * The most recently changed application at the company they work at now, as the jobs list
 * matches a company: "Island Lines Ltd" is "Island Lines".
 */
function atTheirCompany(to: readonly ToAddTo[], { company }: PersonOnPage) {
  const theirs = company === undefined ? '' : companyKey(company);
  if (theirs === '') return undefined;
  return to.find((each) => each.company !== undefined && companyKey(each.company) === theirs);
}

/**
 * Adding people over the database, the application last changed first, and `read` for the page:
 * each way a press fails is logged with its cause and said with its own words.
 */
export function addingPeople(
  db: AppDb,
  read: (tabId: number) => Promise<PersonRead>,
): AddingPeople {
  const records = new RecordsRepository(db);
  // The most recently changed first, as the repository lists them.
  const beside = async (address: string): Promise<Beside> => {
    const page = pageKey(address);
    let on: KnownOn | undefined;
    const to: ToAddTo[] = [];
    for (const { id, title, company, contacts } of await records.list()) {
      const named = company === undefined ? title : `${title} at ${company}`;
      const them = contacts.find(({ link }) => link !== undefined && pageKey(link) === page);
      if (them !== undefined) {
        const { name, role } = them;
        const person = { name, ...(role !== undefined && { headline: role }) };
        on ??= { id, named, contactId: them.id, person };
      } else if (contacts.length < MOST_CONTACTS) {
        to.push({
          id,
          named,
          ...(company === undefined ? {} : { company }),
          contacts: contacts.length,
        });
      }
    }
    return { ...(on !== undefined && { on }), to };
  };
  return {
    beside,
    open: async (tabId) => {
      let answer: PersonRead;
      try {
        answer = await read(tabId);
      } catch (error) {
        logger.warn(`${WHO}: ${ERRORS.personUnread.code}, the page didn’t read who it’s of`, error);
        return { is: 'failed', error: ERRORS.personUnread };
      }
      const { person, address } = answer;
      if (person === undefined) {
        logger.info(`${WHO}: ${ERRORS.personUnfound.code}, nothing on the page read as a person`);
        return { is: 'failed', error: ERRORS.personUnfound };
      }
      let to: readonly ToAddTo[];
      try {
        ({ to } = await beside(address));
      } catch (error) {
        logger.warn(`${WHO}: ${ERRORS.personUnlisted.code}, the applications weren’t read`, error);
        return { is: 'failed', error: ERRORS.personUnlisted };
      }
      const [first] = to;
      if (first === undefined) return { is: 'none' };
      return { is: 'card', person, address, to, chosen: atTheirCompany(to, person) ?? first };
    },
    add: async (to, { person, address }) => {
      const contact = {
        name: person.name,
        ...(person.headline === undefined ? {} : { role: person.headline }),
        link: address,
      };
      try {
        const added = await records.add(to.id, 'contacts', contact);
        if (added !== undefined) return { is: 'added', contactId: added.id };
      } catch (error) {
        logger.warn(`${WHO}: ${ERRORS.personUnkept.code}, a contact wasn’t kept`, error);
        return { is: 'failed', error: ERRORS.personUnkept, gone: false };
      }
      logger.warn(`${WHO}: ${ERRORS.personUnkept.code}, the application was gone`);
      return { is: 'failed', error: ERRORS.personUnkept, gone: true };
    },
    takeOff: async (id, contactId) => {
      try {
        // One that's gone already, by hand or with its application, is off too.
        await records.take(id, 'contacts', contactId);
        return true;
      } catch (error) {
        logger.warn(`${WHO}: ${ERRORS.personNotOff.code}, a contact wasn’t taken off`, error);
        return false;
      }
    },
  };
}
