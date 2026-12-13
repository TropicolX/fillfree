import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { ERRORS } from '../../errors/errors';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import { MOST_CONTACTS } from '../../tracker/record';
import { RecordsRepository } from '../../tracker/records-repository';
import { addingPeople, isContactOn, pageKey, type PersonRead } from './adding-people';

/* Adding a made-up person whose LinkedIn page is open beside the panel to an application. */

const opened: AppDb[] = [];
function freshDb(): AppDb {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return db;
}

let restore: (() => void) | undefined;
afterEach(async () => {
  restore?.();
  restore = undefined;
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

/** What's logged meanwhile: each line's level and message. */
function logged(): [LogLevel, string][] {
  const lines: [LogLevel, string][] = [];
  restore = setLogSink((level, message) => lines.push([level, message]));
  return lines;
}

const AMA = 'https://www.linkedin.com/in/ama-mensah/';
const READ: PersonRead = {
  person: { name: 'Ama Mensah', headline: 'Second Officer at Island Lines' },
  address: AMA,
};

/** Three applications kept a moment apart: the ferry first, the port last. */
async function threeKept(db: AppDb) {
  let clock = 0;
  const records = new RecordsRepository(db, { now: () => (clock += 1) });
  const ferry = await records.create({ title: 'Deck Officer', company: 'Island Lines' });
  const freight = await records.create({ title: 'Cargo Planner', company: 'Northwind Freight' });
  const port = await records.create({ title: 'Harbour Pilot' });
  return { records, ferry, freight, port };
}

describe('the applications someone can be added to', () => {
  it('lists the most recently changed first, named by title and company', async () => {
    const db = freshDb();
    const { ferry, freight, port } = await threeKept(db);
    const people = addingPeople(db, () => Promise.resolve(READ));

    const opened = await people.open(7);

    const to = [
      { id: port.id, named: 'Harbour Pilot', links: [] },
      {
        id: freight.id,
        named: 'Cargo Planner at Northwind Freight',
        company: 'Northwind Freight',
        links: [],
      },
      { id: ferry.id, named: 'Deck Officer at Island Lines', company: 'Island Lines', links: [] },
    ];
    expect(opened).toEqual({ is: 'card', person: READ.person, address: AMA, to, chosen: to[0] });
  });

  it('leaves out an application that keeps as many contacts as it can', async () => {
    const db = freshDb();
    const { records, ferry, freight, port } = await threeKept(db);
    await records.update(freight.id, {
      contacts: Array.from({ length: MOST_CONTACTS }, (_, at) => ({
        id: `c${String(at)}`,
        name: `Kofi Asante ${String(at)}`,
      })),
    });
    const people = addingPeople(db, () => Promise.resolve(READ));

    const opened = await people.open(7);

    expect(opened.is === 'card' && opened.to.map(({ id }) => id)).toEqual([port.id, ferry.id]);
  });

  it('gives each one its contacts’ pages, a LinkedIn page by its own address', async () => {
    const db = freshDb();
    const { records, ferry } = await threeKept(db);
    await records.add(ferry.id, 'contacts', {
      name: 'Ama Mensah',
      link: 'https://uk.linkedin.com/in/Ama-Mensah/overlay/contact-info/',
    });
    await records.add(ferry.id, 'contacts', { name: 'Esi Owusu', link: 'https://esi.example/' });
    await records.add(ferry.id, 'contacts', { name: 'Ato Kwarteng' });
    const people = addingPeople(db, () => Promise.resolve(READ));

    const opened = await people.open(7);

    const to = opened.is === 'card' ? opened.to.find(({ id }) => id === ferry.id) : undefined;
    expect(to?.links).toEqual([AMA, 'https://esi.example/']);
    expect(to !== undefined && isContactOn(to, AMA)).toBe(true);
  });

  it('says whether there’s any', async () => {
    const db = freshDb();
    const people = addingPeople(db, () => Promise.resolve(READ));
    expect(await people.any()).toBe(false);

    await threeKept(db);

    expect(await people.any()).toBe(true);
  });
});

describe('the application chosen at first', () => {
  /** The card's first choice, for someone who works at a company. */
  async function chosenFor(db: AppDb, company: string) {
    const people = addingPeople(db, () =>
      Promise.resolve({ person: { name: 'Ama Mensah', company }, address: AMA }),
    );
    const opened = await people.open(7);
    return opened.is === 'card' ? opened.chosen.id : undefined;
  }

  it('is the one at the company they work at now, though others changed since', async () => {
    const db = freshDb();
    const { ferry } = await threeKept(db);

    expect(await chosenFor(db, 'Island Lines')).toBe(ferry.id);
  });

  it('matches a company as the jobs list does, its legal form and case aside', async () => {
    const db = freshDb();
    const { ferry } = await threeKept(db);

    expect(await chosenFor(db, 'ISLAND LINES Ltd.')).toBe(ferry.id);
  });

  it('is the most recently changed of two at their company', async () => {
    const db = freshDb();
    const { records } = await threeKept(db);
    const later = await records.create({ title: 'Second Officer', company: 'Island Lines' });

    expect(await chosenFor(db, 'Island Lines')).toBe(later.id);
  });

  it('is the most recently changed where none is at their company', async () => {
    const db = freshDb();
    const { port } = await threeKept(db);

    expect(await chosenFor(db, 'Brightwater Ports')).toBe(port.id);
  });
});

describe('reading their page at the press', () => {
  it('says there’s nowhere to add them with no application', async () => {
    const people = addingPeople(freshDb(), () => Promise.resolve(READ));

    expect(await people.open(7)).toEqual({ is: 'none' });
  });

  it('reads the page in the tab pressed beside', async () => {
    const db = freshDb();
    await threeKept(db);
    const tabs: number[] = [];
    const people = addingPeople(db, (tabId) => {
      tabs.push(tabId);
      return Promise.resolve(READ);
    });

    await people.open(7);

    expect(tabs).toEqual([7]);
  });

  it('says it couldn’t read the page where its script didn’t answer, and logs why', async () => {
    const lines = logged();
    const people = addingPeople(freshDb(), () => Promise.reject(new Error('No answer')));

    expect(await people.open(7)).toEqual({ is: 'failed', error: ERRORS.personUnread });
    expect(lines).toEqual([['warn', 'Panel: E312, the page didn’t read who it’s of']]);
  });

  it('says it found no name where nothing on the page read as a person', async () => {
    const lines = logged();
    const people = addingPeople(freshDb(), () => Promise.resolve({ address: AMA }));

    expect(await people.open(7)).toEqual({ is: 'failed', error: ERRORS.personUnfound });
    expect(lines).toEqual([['info', 'Panel: E311, nothing on the page read as a person']]);
  });

  it('says it couldn’t read the applications where the database failed', async () => {
    const db = freshDb();
    await threeKept(db);
    db.close();
    const lines = logged();
    const people = addingPeople(db, () => Promise.resolve(READ));

    expect(await people.open(7)).toEqual({ is: 'failed', error: ERRORS.personUnlisted });
    expect(lines).toEqual([['warn', 'Panel: E314, the applications weren’t read']]);
  });
});

describe('adding them', () => {
  it('keeps their name, their headline as what they do, and their page', async () => {
    const db = freshDb();
    const { records, ferry } = await threeKept(db);
    const people = addingPeople(db, () => Promise.resolve(READ));
    const opened = await people.open(7);
    const to = opened.is === 'card' ? opened.to.find(({ id }) => id === ferry.id) : undefined;
    if (to === undefined || READ.person === undefined) throw new Error('No card');

    expect(await people.add(to, { person: READ.person, address: AMA })).toEqual({ is: 'added' });

    expect((await records.get(ferry.id))?.contacts).toEqual([
      {
        id: expect.any(String) as string,
        name: 'Ama Mensah',
        role: 'Second Officer at Island Lines',
        link: AMA,
      },
    ]);
  });

  it('keeps no role for someone whose page shows no headline', async () => {
    const db = freshDb();
    const { records, ferry } = await threeKept(db);
    const people = addingPeople(db, () => Promise.resolve(READ));

    await people.add(
      { id: ferry.id, named: 'Deck Officer at Island Lines', links: [] },
      { person: { name: 'Ama Mensah' }, address: AMA },
    );

    expect((await records.get(ferry.id))?.contacts[0]).not.toHaveProperty('role');
  });

  it('says the application was gone where it was deleted meanwhile', async () => {
    const db = freshDb();
    const { records, ferry } = await threeKept(db);
    await records.delete(ferry.id);
    const lines = logged();
    const people = addingPeople(db, () => Promise.resolve(READ));

    const added = await people.add(
      { id: ferry.id, named: 'Deck Officer at Island Lines', links: [] },
      { person: { name: 'Ama Mensah' }, address: AMA },
    );

    expect(added).toEqual({ is: 'failed', error: ERRORS.personUnkept, gone: true });
    expect(lines).toEqual([['warn', 'Panel: E313, the application was gone']]);
  });

  it('says it couldn’t add them where the database refused it', async () => {
    const db = freshDb();
    const { ferry } = await threeKept(db);
    const people = addingPeople(db, () => Promise.resolve(READ));
    db.close();
    const lines = logged();

    const added = await people.add(
      { id: ferry.id, named: 'Deck Officer at Island Lines', links: [] },
      { person: { name: 'Ama Mensah' }, address: AMA },
    );

    expect(added).toEqual({ is: 'failed', error: ERRORS.personUnkept, gone: false });
    expect(lines).toEqual([['warn', 'Panel: E313, a contact wasn’t kept']]);
  });
});

describe('a contact’s page as the card compares it', () => {
  it('is a LinkedIn page’s own address, in lower case', () => {
    expect(pageKey('https://www.linkedin.com/in/Ama-Mensah/overlay/contact-info/')).toBe(AMA);
  });

  it('is any other page as it is, in lower case', () => {
    expect(pageKey('https://Esi.example/About')).toBe('https://esi.example/about');
  });
});
