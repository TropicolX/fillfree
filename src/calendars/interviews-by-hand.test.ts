import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { Totals } from '../totals/totals';
import { RecordsRepository } from '../tracker/records-repository';
import { InterviewsByHand, isByHand } from './interviews-by-hand';
import { KeptInterviews } from './kept-interviews';

/* Interviews a person adds themselves, over a database of made-up applications. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 10, 9);
const PAGE = 'https://job-boards.greenhouse.io/northwind/jobs/1';

/** A database with two applications on the board. */
async function board() {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  const records = new RecordsRepository(db, { now: () => NOW });
  const planner = await records.keep({ address: PAGE, title: 'Fleet Planner' });
  const pilot = await records.keep({ address: `${PAGE}2`, title: 'Harbour Pilot' });
  return {
    db,
    kept: new KeptInterviews(db),
    byHand: new InterviewsByHand(db, new Totals(db), () => NOW),
    planner: planner.id,
    pilot: pilot.id,
  };
}

const at = (recordId: string, hours: number, place = '') => ({
  recordId,
  start: NOW + hours * HOUR,
  end: NOW + (hours + 1) * HOUR,
  place,
});

describe('an interview added by hand', () => {
  it('is kept on its application as one found is, counted once, and no calendar’s read takes it away', async () => {
    const { db, kept, byHand, planner } = await board();
    const uid = await byHand.add(at(planner, 24, '12 Quay Street'));

    // Read with nothing in it, over all time.
    await kept.keep('calendar-1', [], 0, Infinity, NOW);
    const [row] = await kept.forRecord(planner);
    expect(row).toEqual({
      ...at(planner, 24, '12 Quay Street'),
      uid,
      calendarId: 'by-hand',
      title: '',
      people: [],
      foundAt: NOW,
      counted: true,
    });
    expect(row !== undefined && isByHand(row)).toBe(true);
    expect((await db.totals.toArray())[0]?.counts).toEqual({ interviews: 1 });
  });

  it('is edited with its steps and what they wrote about it as they were, and moved to another application', async () => {
    const { db, kept, byHand, planner, pilot } = await board();
    const uid = await byHand.add(at(planner, 24));
    await kept.tick(uid, 'posting', true);
    await kept.addStep(uid, 'Print the plan');
    await kept.remember(uid, 'Ask about the depot');
    const [was] = await kept.forRecord(planner);

    expect(await byHand.edit(uid, at(pilot, 48, 'https://meet.example/quay'))).toBe(true);
    expect(await kept.forRecord(planner)).toEqual([]);
    expect(await kept.forRecord(pilot)).toEqual([
      { ...was, ...at(pilot, 48, 'https://meet.example/quay') },
    ]);
    expect((await db.totals.toArray())[0]?.counts).toEqual({ interviews: 1 });
  });

  it('is deleted, and put back whole', async () => {
    const { db, kept, byHand, planner } = await board();
    const uid = await byHand.add(at(planner, 24));
    await kept.tick(uid, 'posting', true);
    const [was] = await kept.forRecord(planner);

    const taken = await byHand.delete(uid);
    expect(taken).toEqual(was);
    expect(await db.interviews.count()).toBe(0);
    if (taken !== undefined) await byHand.putBack(taken);
    expect(await kept.forRecord(planner)).toEqual([was]);
  });

  it('is refused on an application that’s gone, added or edited, nothing changed', async () => {
    const { db, byHand, planner } = await board();
    await expect(byHand.add(at('gone', 24))).rejects.toThrow('is gone');
    expect(await db.interviews.count()).toBe(0);
    expect(await db.totals.count()).toBe(0);
    const uid = await byHand.add(at(planner, 24));
    await expect(byHand.edit(uid, at('gone', 48))).rejects.toThrow('is gone');
    expect(await db.interviews.get(uid)).toMatchObject(at(planner, 24));
  });

  it('isn’t put back once its application is gone', async () => {
    const { db, byHand, planner } = await board();
    const taken = await byHand.delete(await byHand.add(at(planner, 24)));
    if (taken === undefined) throw new Error('It wasn’t deleted.');
    await db.records.delete(planner);
    await expect(byHand.putBack(taken)).rejects.toThrow('is gone');
    expect(await db.interviews.count()).toBe(0);
  });

  it('says so where it’s gone already, and never edits or deletes one a calendar has', async () => {
    const { db, kept, byHand, planner } = await board();
    expect(await byHand.edit('gone', at(planner, 24))).toBe(false);
    expect(await byHand.delete('gone')).toBeUndefined();
    const found = {
      ...at(planner, 24),
      uid: 'found',
      calendarId: 'calendar-1',
      title: 'Interview, Northwind Freight',
      people: [],
    };
    await kept.keep('calendar-1', [found], 0, Infinity, NOW);
    expect(await byHand.edit('found', at(planner, 48))).toBe(false);
    expect(await byHand.delete('found')).toBeUndefined();
    expect(await db.interviews.get('found')).toMatchObject(found);
  });
});
