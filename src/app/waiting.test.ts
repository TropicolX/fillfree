import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { KeptInterviews, type KeptInterview } from '../calendars/kept-interviews';
import { type LogLevel, setLogSink } from '../lib/logger';
import { AppDb } from '../storage/db';
import { RecordsRepository } from '../tracker/records-repository';
import { countsAt, NOTHING, waitingView } from './waiting';

/* What the rail counts beside Applications and Interviews, over a database of its own. */

const opened: AppDb[] = [];
let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => logged.push({ level, message }));
afterEach(async () => {
  logged = [];
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});
afterAll(restoreLog);

const HOUR = 3_600_000;
/** Noon on 15 December, in the device's own time, as the days steps are due by are. */
const NOON = new Date(2026, 11, 15, 12).getTime();

const interview = (uid: string, recordId?: string, end = NOON + 2 * HOUR) => ({
  uid,
  calendarId: 'calendar-1',
  ...(recordId === undefined ? {} : { recordId }),
  title: `Interview ${uid}`,
  start: end - HOUR,
  end,
  place: '',
  people: [],
});

describe('what the rail counts', () => {
  it('is the steps due today or before, and the interviews not over yet', () => {
    const waiting = {
      due: ['2026-12-01', '2026-12-14', '2026-12-15', '2026-12-16', '2027-01-15'],
      ends: [NOON - HOUR, NOON, NOON + 1, NOON + 30 * 24 * HOUR],
    };

    // One that ends at this moment is over; one going on now is still to come.
    expect(countsAt(waiting, NOON)).toEqual({ due: 3, coming: 2 });
    expect(countsAt(NOTHING, NOON)).toEqual({ due: 0, coming: 0 });
  });

  it('counts a step due tomorrow from midnight, in the device’s own time', () => {
    const waiting = { due: ['2026-12-16'], ends: [] };

    expect(countsAt(waiting, new Date(2026, 11, 15, 23, 59, 59).getTime()).due).toBe(0);
    expect(countsAt(waiting, new Date(2026, 11, 16).getTime()).due).toBe(1);
  });

  it('is read from the steps not done with a day and the interviews the page shows, as they change', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const records = new RecordsRepository(db);
    const kept = new KeptInterviews(db);
    const pilot = await records.keep({
      address: 'https://careers.brightwater.example/jobs/9',
      title: 'Harbour Pilot',
      by: 'panel',
    });
    await records.add(pilot.id, 'steps', { words: 'Call Ama back', due: '2026-12-15', at: 1 });
    await records.add(pilot.id, 'steps', { words: 'Send the portfolio', due: '2026-12-18', at: 2 });
    await records.add(pilot.id, 'steps', { words: 'Read up on the fleet', at: 3 });
    await records.add(pilot.id, 'steps', {
      words: 'Book the ferry',
      due: '2026-12-10',
      at: 4,
      doneAt: 5,
    });
    // An application that can't be read: neither its step nor its interview is shown anywhere.
    await db.table('records').put({
      id: 'broken',
      updatedAt: 1,
      steps: [{ id: 's', words: 'Follow up', due: '2026-12-01', at: 1 }],
    });
    await kept.keep(
      'calendar-1',
      [
        interview('on-pilot', pilot.id),
        interview('on-none'),
        interview('on-broken', 'broken'),
        interview('on-gone', 'gone'),
      ],
      0,
      Infinity,
      NOON,
    );
    const view = waitingView(records, kept);
    const stop = view.subscribe(() => undefined);

    await vi.waitFor(() => {
      expect(view.value().due.toSorted()).toEqual(['2026-12-15', '2026-12-18']);
    });
    expect(view.value().ends).toEqual([NOON + 2 * HOUR, NOON + 2 * HOUR]);
    await records.add(pilot.id, 'steps', { words: 'Write to Kofi', due: '2026-12-12', at: 6 });
    await vi.waitFor(() => {
      expect(countsAt(view.value(), NOON)).toEqual({ due: 2, coming: 2 });
    });
    stop();
  });

  it('is nothing while it can’t be read, logged once, and there once it can', async () => {
    let failing = true;
    const one: KeptInterview = { ...interview('one'), foundAt: NOON };
    const all = vi.fn(() =>
      failing ? Promise.reject(new Error('The database closed')) : Promise.resolve([one]),
    );
    const view = waitingView({ list: () => Promise.resolve([]) }, { all }, 10);
    const stop = view.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(all.mock.calls.length).toBeGreaterThan(2);
    });

    expect(view.value()).toEqual(NOTHING);
    expect(logged).toEqual([
      { level: 'error', message: 'Dashboard: what the rail counts couldn’t be read' },
    ]);
    failing = false;
    await vi.waitFor(() => {
      expect(view.value()).toEqual({ due: [], ends: [one.end] });
    });
    stop();
  });
});
