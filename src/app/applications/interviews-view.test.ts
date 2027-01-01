import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { KeptInterviews, type KeptInterview } from '../../calendars/kept-interviews';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import { interviewsView } from './interviews-view';

/* An application's interviews as its page reads them, over a database of its own. */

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

const uids = (found: readonly KeptInterview[] | 'unread' | undefined) =>
  typeof found === 'object' ? found.map(({ uid }) => uid) : found;

describe('an application’s interviews as its page reads them', () => {
  it('are those kept for it, read again as a calendar’s read finds more', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const kept = new KeptInterviews(db);
    await kept.keep('calendar-1', [interview('one', 'record-1')], 0, Infinity, NOW);
    const view = interviewsView(kept)('record-1');
    const stop = view.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(uids(view.value())).toEqual(['one']);
    });

    await kept.keep(
      'calendar-1',
      [interview('one', 'record-1'), interview('two', 'record-1'), interview('else', 'record-2')],
      0,
      Infinity,
      NOW,
    );

    await vi.waitFor(() => {
      expect(uids(view.value())).toEqual(['one', 'two']);
    });
    stop();
  });

  it('are said unread while they can’t be read, logged once, and there once they can', async () => {
    let failing = true;
    const one: KeptInterview = { ...interview('one', 'record-1'), foundAt: NOW };
    const forRecord = vi.fn(() =>
      failing ? Promise.reject(new Error('The database closed')) : Promise.resolve([one]),
    );
    const view = interviewsView({ forRecord }, 10)('record-1');
    const stop = view.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(forRecord.mock.calls.length).toBeGreaterThan(2);
    });

    expect(view.value()).toBe('unread');
    expect(logged).toEqual([
      {
        level: 'error',
        message: 'Applications: an application’s interviews couldn’t be read',
      },
    ]);
    failing = false;
    await vi.waitFor(() => {
      expect(view.value()).toEqual([one]);
    });
    stop();
  });
});
