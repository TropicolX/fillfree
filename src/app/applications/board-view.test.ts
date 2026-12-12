import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { JobsRepository } from '../../jobs/jobs-repository';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import type { Card } from './board';
import { boardView } from './board-view';

/* The tracker's board as the Applications page reads it, over a database of its own. */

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

/** The cards the board shows now, or none while it reads or where it can’t. */
const cardsOf = (value: readonly Card[] | 'unread' | undefined): readonly Card[] =>
  typeof value === 'object' ? value : [];

describe('the board as the page reads it', () => {
  it('is every application as its card, by its job where the feed has it, read again as it changes', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const jobs = new JobsRepository(db);
    const records = new RecordsRepository(db);
    const job = await jobs.keep({
      source: 'remote-ok',
      sourceId: '7',
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      place: 'Ystad, Sweden',
      listing: 'https://remote-ok.example/jobs/7',
    });
    const view = boardView(records, jobs);
    const stop = view.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(view.value()).toEqual([]);
    });

    const kept = await records.keep({
      address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
      title: 'Job Application for Fleet Planner at Northwind Freight',
      jobId: job.id,
      by: 'agent',
    });
    await records.keep({
      address: 'https://careers.brightwater.example/jobs/9',
      title: 'Harbour Pilot',
      by: 'panel',
    });
    await vi.waitFor(() => {
      expect(view.value()).toHaveLength(2);
    });
    await records.move(kept.id, 'screening');

    await vi.waitFor(() => {
      expect(cardsOf(view.value()).map(({ title, stage }) => [title, stage])).toEqual(
        expect.arrayContaining([
          ['Fleet Planner', 'screening'],
          ['Harbour Pilot', 'saved'],
        ]),
      );
    });
    stop();
  });

  it('leaves out a record that can’t be read, and shows the rest', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const records = new RecordsRepository(db);
    await records.keep({
      address: 'https://jobs.lever.co/n/1/apply',
      title: 'Fleet Planner',
      by: 'panel',
    });
    await db.table('records').put({ id: 'broken', updatedAt: 1, address: 'not an address' });
    const view = boardView(records, new JobsRepository(db));
    const stop = view.subscribe(() => undefined);

    await vi.waitFor(() => {
      expect(cardsOf(view.value()).map(({ title }) => title)).toEqual(['Fleet Planner']);
    });
    stop();
  });

  it('is unread while the records can’t be read, logged once, and comes back once they can', async () => {
    let failures = 3;
    const view = boardView(
      {
        list: () => {
          failures -= 1;
          return failures >= 0
            ? Promise.reject(new Error('The database is closed.'))
            : Promise.resolve([]);
        },
      },
      { get: () => Promise.resolve(undefined) },
      10,
    );
    const shown: unknown[] = [];
    const stop = view.subscribe(() => shown.push(view.value()));

    await vi.waitFor(() => {
      expect(shown).toEqual(['unread', []]);
    });
    expect(logged).toEqual([
      { level: 'error', message: 'Applications: the tracker’s records couldn’t be read' },
    ]);
    stop();
  });
});
