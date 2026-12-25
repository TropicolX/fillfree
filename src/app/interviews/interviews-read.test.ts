import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { KeptInterviews, type KeptInterview } from '../../calendars/kept-interviews';
import { JobsRepository } from '../../jobs/jobs-repository';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import type { Stage } from '../../tracker/record';
import { RecordsRepository } from '../../tracker/records-repository';
import { type InterviewsRead, interviewsRead } from './interviews-read';

/* The Interviews page's interviews as it reads them, over a database of its own. */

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
const NOW = Date.UTC(2026, 11, 10, 9);

const interview = (uid: string, recordId: string): Omit<KeptInterview, 'foundAt'> => ({
  uid,
  calendarId: 'calendar-1',
  recordId,
  title: `Interview ${uid}`,
  start: NOW + HOUR,
  end: NOW + 2 * HOUR,
  place: '',
  people: [],
});

/** Each interview listed, by its uid, with what names its application. */
const shown = (read: InterviewsRead | 'unread' | undefined) =>
  typeof read === 'object'
    ? read.listed.map(({ interview: { uid }, application: { title, company }, contacts }) => ({
        uid,
        title,
        company,
        contacts: contacts.map(({ name }) => name),
      }))
    : read;

describe('the Interviews page’s interviews', () => {
  it('are each with its application, named as its card is, read again as more are found, leaving off one whose application is gone and keeping apart those on none', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const jobs = new JobsRepository(db);
    const records = new RecordsRepository(db);
    const settings = new SettingsRepository(db);
    const kept = new KeptInterviews(db);
    const job = await jobs.keep({
      source: 'remote-ok',
      sourceId: '7',
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      place: 'Ystad, Sweden',
      listing: 'https://remote-ok.example/jobs/7',
    });
    const fleet = await records.keep({
      address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
      title: 'Job Application for Fleet Planner at Northwind Freight',
      jobId: job.id,
      by: 'agent',
      contacts: [{ id: 'c1', name: 'Ama Mensah', email: 'ama@northwind.example' }],
    });
    const pilot = await records.keep({
      address: 'https://careers.brightwater.example/jobs/9',
      title: 'Harbour Pilot',
      by: 'panel',
    });
    await kept.keep('calendar-1', [interview('one', fleet.id)], 0, Infinity, NOW);
    const view = interviewsRead({
      kept,
      records,
      jobs,
      calendars: () => settings.get('calendars'),
    });
    const stop = view.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(shown(view.value())).toEqual([
        {
          uid: 'one',
          title: 'Fleet Planner',
          company: 'Northwind Freight',
          contacts: ['Ama Mensah'],
        },
      ]);
    });
    expect(view.value()).toMatchObject({ calendars: 0 });

    await settings.set('calendars', [
      { id: 'calendar-1', site: 'calendar.google.com', shown: 'Ama', addedAt: NOW },
    ]);
    const { recordId: _none, ...screen } = interview('screen', '');
    await kept.keep(
      'calendar-1',
      [
        interview('one', fleet.id),
        interview('two', pilot.id),
        interview('gone', 'deleted'),
        screen,
      ],
      0,
      Infinity,
      NOW,
    );

    await vi.waitFor(() => {
      expect(shown(view.value())).toEqual([
        {
          uid: 'one',
          title: 'Fleet Planner',
          company: 'Northwind Freight',
          contacts: ['Ama Mensah'],
        },
        { uid: 'two', title: 'Harbour Pilot', company: undefined, contacts: [] },
      ]);
    });
    // One whose title only says it's an interview is on no application, apart.
    expect(view.value()).toMatchObject({ unplaced: [{ ...screen, foundAt: NOW }], calendars: 1 });
    stop();
  });

  it('offer those past Saved to put one on or move one to, the most recently changed first, while there’s any interview', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const records = new RecordsRepository(db);
    const kept = new KeptInterviews(db);
    const add = async (title: string, stage: Stage, updatedAt: number) => {
      const made = await records.addByHand({ title, stage });
      const { id } = 'added' in made ? made.added : made.already;
      await db.records.update(id, { updatedAt });
      return id;
    };
    const deck = await add('Deck Officer', 'applied', NOW - 2 * HOUR);
    const steward = await add('Ferry Steward', 'saved', NOW);
    const pilot = await add('Harbour Pilot', 'interviewing', NOW - HOUR);
    const view = interviewsRead({
      kept,
      records,
      jobs: new JobsRepository(db),
      calendars: () => Promise.resolve([]),
    });
    const stop = view.subscribe(() => undefined);
    const offered = () => {
      const read = view.value();
      return typeof read === 'object' ? read.applications : read;
    };

    await vi.waitFor(() => {
      expect(view.value()).toMatchObject({ listed: [], unplaced: [] });
    });
    // Offered with no interviews too, as "Add an interview" asks which one it's for.
    expect(offered()).toEqual([
      { id: pilot, title: 'Harbour Pilot' },
      { id: deck, title: 'Deck Officer' },
    ]);
    // One on an application in Saved, as one they chose before moving it back: named for its
    // interview, still not offered.
    await kept.keep(
      'calendar-1',
      [interview('one', deck), interview('two', steward)],
      0,
      Infinity,
      NOW,
    );

    await vi.waitFor(() => {
      expect(offered()).toEqual([
        { id: pilot, title: 'Harbour Pilot' },
        { id: deck, title: 'Deck Officer' },
      ]);
    });
    expect(shown(view.value())).toContainEqual({
      uid: 'two',
      title: 'Ferry Steward',
      company: undefined,
      contacts: [],
    });
    stop();
  });

  it('are “unread” while they can’t be read, logged once, and there once they can', async () => {
    let failing = true;
    const all = vi.fn(() =>
      failing ? Promise.reject(new Error('The database closed')) : Promise.resolve([]),
    );
    const view = interviewsRead(
      {
        kept: { all },
        records: { list: () => Promise.resolve([]) },
        jobs: { get: () => Promise.resolve(undefined) },
        calendars: () => Promise.resolve([]),
      },
      10,
    );
    const stop = view.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(all.mock.calls.length).toBeGreaterThan(2);
    });

    expect(view.value()).toBe('unread');
    expect(logged).toEqual([
      { level: 'error', message: 'Interviews: the interviews couldn’t be read' },
    ]);
    failing = false;
    await vi.waitFor(() => {
      expect(view.value()).toEqual({ listed: [], unplaced: [], applications: [], calendars: 0 });
    });
    stop();
  });
});
