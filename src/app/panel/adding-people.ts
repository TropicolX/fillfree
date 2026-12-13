import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { companyKey } from '../../jobs/match';
import { logger } from '../../lib/logger';
import { linkedInPersonAddress, type PersonOnPage } from '../../page/person/linkedin-person';
import type { AppDb } from '../../storage/db';
import { MOST_CONTACTS } from '../../tracker/record';
import { RecordsRepository } from '../../tracker/records-repository';

/** An application someone can be added to, as the card lists it. */
export interface ToAddTo {
  id: string;
  /** "Deck Officer at Island Lines", or its title alone where it names no company. */
  named: string;
  company?: string;
  /** Its contacts' pages, as their own pages' addresses where they're LinkedIn's. */
  links: readonly string[];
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
  | ({ is: 'card'; to: ToAddTo[]; chosen: ToAddTo } & PersonToAdd)
  | { is: 'none' }
  | { is: 'failed'; error: ErrorEntry };

/** "Add to contacts"' answer. Where the application was gone, `gone` says so. */
export type Added = { is: 'added' } | { is: 'failed'; error: ErrorEntry; gone: boolean };

/** Adding someone whose LinkedIn page is open beside the panel to an application (SPEC 4.10). */
export interface AddingPeople {
  /** Whether any application can take one more contact, to offer the press at all. */
  any: () => Promise<boolean>;
  /** Reads the page in a tab and the applications to choose from, at the person's press. */
  open: (tabId: number) => Promise<Opened>;
  /** Keeps them as a contact on the application chosen. */
  add: (to: ToAddTo, them: PersonToAdd) => Promise<Added>;
}

/** A contact's page as the card compares it: a LinkedIn profile by its own address. */
export const pageKey = (link: string) => (linkedInPersonAddress(link) ?? link).toLowerCase();

/** Whether they're a contact on the application already, by their page. */
export const isContactOn = (to: ToAddTo, address: string) => to.links.includes(pageKey(address));

const WHO = 'Panel';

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
 * The applications that can take one more contact, the most recently changed first, and the
 * press's reads, each way it fails logged with its cause and said with its own words.
 */
export function addingPeople(
  db: AppDb,
  read: (tabId: number) => Promise<PersonRead>,
): AddingPeople {
  const records = new RecordsRepository(db);
  // The most recently changed first, as the repository lists them.
  const listed = async () =>
    (await records.list())
      .filter(({ contacts }) => contacts.length < MOST_CONTACTS)
      .map(({ id, title, company, contacts }) => ({
        id,
        named: company === undefined ? title : `${title} at ${company}`,
        ...(company === undefined ? {} : { company }),
        links: contacts.flatMap(({ link }) => (link === undefined ? [] : [pageKey(link)])),
      }));
  return {
    any: async () => (await listed()).length > 0,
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
      let to: ToAddTo[];
      try {
        to = await listed();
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
        if ((await records.add(to.id, 'contacts', contact)) !== undefined) return { is: 'added' };
      } catch (error) {
        logger.warn(`${WHO}: ${ERRORS.personUnkept.code}, a contact wasn’t kept`, error);
        return { is: 'failed', error: ERRORS.personUnkept, gone: false };
      }
      logger.warn(`${WHO}: ${ERRORS.personUnkept.code}, the application was gone`);
      return { is: 'failed', error: ERRORS.personUnkept, gone: true };
    },
  };
}
