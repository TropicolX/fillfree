import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { JobsRepository } from '../../jobs/jobs-repository';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import { applicationView, type Reading } from './application-view';

/* An application as its page reads it, over a database of its own. */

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

function database() {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return { db, jobs: new JobsRepository(db), records: new RecordsRepository(db) };
}

/** The application's stage and its job's title, as the page reads them now. */
const shownOf = (reading: Reading) =>
  typeof reading === 'object' ? { stage: reading.record.stage, job: reading.job?.title } : reading;

describe('an application as its page reads it', () => {
  it('is the application with its job where the feed has it, read again as it changes', async () => {
    const { jobs, records } = database();
    const job = await jobs.keep({
      source: 'remote-ok',
      sourceId: '7',
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      place: 'Ystad, Sweden',
      listing: 'https://remote-ok.example/jobs/7',
    });
    const kept = await records.keep({
      address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
      title: 'Job Application for Fleet Planner at Northwind Freight',
      jobId: job.id,
      by: 'agent',
    });
    const view = applicationView(records, jobs)(kept.id);
    const stop = view.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(shownOf(view.value())).toEqual({ stage: 'saved', job: 'Fleet Planner' });
    });

    await records.move(kept.id, 'screening');

    await vi.waitFor(() => {
      expect(shownOf(view.value())).toEqual({ stage: 'screening', job: 'Fleet Planner' });
    });
    stop();
  });

  it('is the application alone where the feed doesn’t have its job', async () => {
    const { jobs, records } = database();
    const kept = await records.keep({
      address: 'https://careers.brightwater.example/jobs/9',
      title: 'Harbour Pilot',
      jobId: 'gone-from-the-feed',
      by: 'panel',
    });
    const view = applicationView(records, jobs)(kept.id);
    const stop = view.subscribe(() => undefined);

    await vi.waitFor(() => {
      expect(view.value()).toEqual({ record: kept });
    });
    stop();
  });

  it('is gone where there’s none at its address, or it was deleted', async () => {
    const { jobs, records } = database();
    const kept = await records.keep({
      address: 'https://careers.brightwater.example/jobs/9',
      title: 'Harbour Pilot',
      by: 'panel',
    });
    const none = applicationView(records, jobs)('not-one');
    const view = applicationView(records, jobs)(kept.id);
    const stops = [none.subscribe(() => undefined), view.subscribe(() => undefined)];
    await vi.waitFor(() => {
      expect(none.value()).toBe('gone');
      expect(shownOf(view.value())).toEqual({ stage: 'saved', job: undefined });
    });

    await records.delete(kept.id);

    await vi.waitFor(() => {
      expect(view.value()).toBe('gone');
    });
    for (const stop of stops) stop();
  });

  it('is unread where its record can’t be read, logged once', async () => {
    const { db, jobs, records } = database();
    await db.table('records').put({ id: 'broken', updatedAt: 1, address: 'not an address' });
    const view = applicationView(records, jobs)('broken');
    const stop = view.subscribe(() => undefined);

    await vi.waitFor(() => {
      expect(view.value()).toBe('unread');
    });
    expect(logged).toEqual([
      { level: 'error', message: 'Applications: an application couldn’t be read' },
    ]);
    stop();
  });

  it('is unread while it can’t be read, logged once, and comes back once it can', async () => {
    let failures = 3;
    const view = applicationView(
      {
        get: () => {
          failures -= 1;
          return failures >= 0
            ? Promise.reject(new Error('The database is closed.'))
            : Promise.resolve(undefined);
        },
      },
      { get: () => Promise.resolve(undefined) },
      10,
    )('r1');
    const shown: unknown[] = [];
    const stop = view.subscribe(() => shown.push(view.value()));

    await vi.waitFor(() => {
      expect(shown).toEqual(['unread', 'gone']);
    });
    expect(logged).toEqual([
      { level: 'error', message: 'Applications: an application couldn’t be read' },
    ]);
    stop();
  });
});
