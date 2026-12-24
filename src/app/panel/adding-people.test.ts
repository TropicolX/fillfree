import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ERRORS } from '../../errors/errors';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import { MOST_CONTACTS } from '../../tracker/record';
import { RecordsRepository } from '../../tracker/records-repository';
import { addingPeople, besideView, pageKey, type PersonRead } from './adding-people';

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
      { id: port.id, named: 'Harbour Pilot', contacts: 0 },
      {
        id: freight.id,
        named: 'Cargo Planner at Northwind Freight',
        company: 'Northwind Freight',
        contacts: 0,
      },
      { id: ferry.id, named: 'Deck Officer at Island Lines', company: 'Island Lines', contacts: 0 },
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

  it('says how many contacts each has, and leaves out the ones they’re on', async () => {
    const db = freshDb();
    const { records, ferry, freight, port } = await threeKept(db);
    await records.add(ferry.id, 'contacts', { name: 'Ama Mensah', link: AMA });
    await records.add(freight.id, 'contacts', { name: 'Esi Owusu', link: 'https://esi.example/' });
    await records.add(freight.id, 'contacts', { name: 'Ato Kwarteng' });
    const people = addingPeople(db, () => Promise.resolve(READ));

    const opened = await people.open(7);

    expect(opened.is === 'card' && opened.to.map(({ id, contacts }) => [id, contacts])).toEqual([
      [freight.id, 2],
      [port.id, 0],
    ]);
  });
});

describe('what someone’s page says from its address', () => {
  it('is nothing with no application, then where they can be added', async () => {
    const db = freshDb();
    const people = addingPeople(db, () => Promise.resolve(READ));
    expect(await people.beside(AMA)).toEqual({ to: [] });

    const { ferry, freight, port } = await threeKept(db);

    const { on, to } = await people.beside(AMA);
    expect(on).toBeUndefined();
    expect(to.map(({ id }) => id)).toEqual([port.id, freight.id, ferry.id]);
  });

  it('is where they’re a contact and who they are there, by their page however it’s written', async () => {
    const db = freshDb();
    const { records, ferry, freight, port } = await threeKept(db);
    const kept = await records.add(ferry.id, 'contacts', {
      name: 'Ama Mensah',
      role: 'Met at the port',
      link: 'https://uk.linkedin.com/in/Ama-Mensah/overlay/contact-info/',
    });
    const people = addingPeople(db, () => Promise.reject(new Error('Nothing is read.')));

    const { on, to } = await people.beside(AMA);

    expect(on).toEqual({
      id: ferry.id,
      named: 'Deck Officer at Island Lines',
      contactId: kept?.id,
      person: { name: 'Ama Mensah', headline: 'Met at the port' },
    });
    expect(to.map(({ id }) => id)).toEqual([port.id, freight.id]);
  });

  it('is the application changed last, of two they’re on', async () => {
    const db = freshDb();
    const { records, ferry, freight } = await threeKept(db);
    await records.add(ferry.id, 'contacts', { name: 'Ama Mensah', link: AMA });
    await records.add(freight.id, 'contacts', { name: 'Ama M.', link: AMA });
    const people = addingPeople(db, () => Promise.resolve(READ));

    const { on } = await people.beside(AMA);

    expect(on?.id).toBe(freight.id);
    expect(on?.person).toEqual({ name: 'Ama M.' });
  });

  it('is read again as the applications change', async () => {
    const db = freshDb();
    const { records, ferry } = await threeKept(db);
    const view = besideView(
      addingPeople(db, () => Promise.resolve(READ)),
      AMA,
    );
    const stop = view.subscribe(() => undefined);
    const now = () => {
      const beside = view.value();
      return typeof beside === 'object' ? beside.on?.id : beside;
    };
    await vi.waitFor(() => {
      expect(view.value()).toBeTypeOf('object');
    });
    expect(now()).toBeUndefined();
    await records.add(ferry.id, 'contacts', { name: 'Ama Mensah', link: AMA });
    await vi.waitFor(() => {
      expect(now()).toBe(ferry.id);
    });
    stop();
  });

  it('is “unread” while the applications can’t be, logged once', async () => {
    const lines = logged();
    let reads = 0;
    const view = besideView(
      {
        beside: () => {
          reads += 1;
          return Promise.reject(new Error('Closed.'));
        },
      },
      AMA,
    );
    const stop = view.subscribe(() => undefined);
    await vi.waitFor(
      () => {
        expect(reads).toBeGreaterThan(1);
      },
      { timeout: 3_000 },
    );
    stop();
    expect(view.value()).toBe('unread');
    expect(lines).toEqual([['warn', 'Panel: whether someone’s a contact wasn’t read']]);
  });

  it('is logged again where they can’t be read once they had been', async () => {
    const lines = logged();
    const answers = [false, true, false];
    let reads = 0;
    const db = freshDb();
    const { records, ferry } = await threeKept(db);
    const people = addingPeople(db, () => Promise.resolve(READ));
    const view = besideView(
      {
        beside: async (address) => {
          const beside = await people.beside(address);
          const answer = answers[reads] ?? true;
          reads += 1;
          if (!answer) throw new Error('Closed.');
          return beside;
        },
      },
      AMA,
    );
    const stop = view.subscribe(() => undefined);
    await vi.waitFor(
      () => {
        expect(view.value()).toBeTypeOf('object');
      },
      { timeout: 3_000 },
    );
    await records.add(ferry.id, 'contacts', { name: 'Ama Mensah', link: AMA });
    await vi.waitFor(() => {
      expect(reads).toBeGreaterThan(2);
      expect(lines).toHaveLength(2);
    });
    stop();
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

    const added = await people.add(to, { person: READ.person, address: AMA });

    const contacts = (await records.get(ferry.id))?.contacts;
    expect(added).toEqual({ is: 'added', contactId: contacts?.[0]?.id });
    expect(contacts).toEqual([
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
      { id: ferry.id, named: 'Deck Officer at Island Lines', contacts: 0 },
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
      { id: ferry.id, named: 'Deck Officer at Island Lines', contacts: 0 },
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
      { id: ferry.id, named: 'Deck Officer at Island Lines', contacts: 0 },
      { person: { name: 'Ama Mensah' }, address: AMA },
    );

    expect(added).toEqual({ is: 'failed', error: ERRORS.personUnkept, gone: false });
    expect(lines).toEqual([['warn', 'Panel: E313, a contact wasn’t kept']]);
  });
});

describe('taking them off again', () => {
  it('takes off the contact the add made, and no other', async () => {
    const db = freshDb();
    const { records, ferry } = await threeKept(db);
    await records.add(ferry.id, 'contacts', { name: 'Esi Owusu' });
    const people = addingPeople(db, () => Promise.resolve(READ));
    const added = await people.add(
      { id: ferry.id, named: 'Deck Officer at Island Lines', contacts: 1 },
      { person: { name: 'Ama Mensah' }, address: AMA },
    );
    if (added.is !== 'added') throw new Error('Not added');

    expect(await people.takeOff(ferry.id, added.contactId)).toBe(true);

    expect((await records.get(ferry.id))?.contacts.map(({ name }) => name)).toEqual(['Esi Owusu']);
    // Gone already, they're off.
    expect(await people.takeOff(ferry.id, added.contactId)).toBe(true);
  });

  it('says they stayed where the database failed, and logs why', async () => {
    const db = freshDb();
    const { ferry } = await threeKept(db);
    const people = addingPeople(db, () => Promise.resolve(READ));
    db.close();
    const lines = logged();

    expect(await people.takeOff(ferry.id, 'c1')).toBe(false);

    expect(lines).toEqual([['warn', 'Panel: E316, a contact wasn’t taken off']]);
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
