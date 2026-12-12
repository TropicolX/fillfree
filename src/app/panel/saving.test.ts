import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { ERRORS } from '../../errors/errors';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { JobOnPage } from '../../page/posting/job';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import { savingIn } from './saving';

/* Saving a made-up job open beside the panel, as the page's script reads it. */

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

/** What's logged meanwhile: each line's level, message and details. */
function logged(): [LogLevel, string, unknown[]][] {
  const lines: [LogLevel, string, unknown[]][] = [];
  restore = setLogSink((level, message, details) => lines.push([level, message, details]));
  return lines;
}

const ADDRESS = 'https://www.linkedin.com/jobs/view/4100000000/';

const JOB: JobOnPage = {
  title: 'Second Officer',
  company: 'Brightwater Ports',
  place: 'Rotterdam, Netherlands',
  facts: { pay: { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' } },
  parts: [{ headings: ['About the job'], lines: ['Keep the night watch on the harbour ferry.'] }],
  from: 'page',
};

describe('saving the job beside the panel', () => {
  it('keeps the job the page read, and says what it kept', async () => {
    const db = freshDb();
    const saving = savingIn(db, () => Promise.resolve({ job: JOB, address: ADDRESS }));

    const saved = await saving.save(7);

    const record = await new RecordsRepository(db).at(ADDRESS);
    expect(saved).toEqual({
      is: 'saved',
      job: {
        id: record?.id,
        title: 'Second Officer',
        company: 'Brightwater Ports',
        place: 'Rotterdam, Netherlands',
        pay: { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' },
      },
    });
    expect(record?.stage).toBe('saved');
  });

  it('asks the page in the tab and frame it was given', async () => {
    const asked: [number, string | undefined][] = [];
    const saving = savingIn(freshDb(), (tabId, frame) => {
      asked.push([tabId, frame]);
      return Promise.resolve({ job: JOB, address: ADDRESS });
    });
    await saving.save(7);
    await saving.save(7, 'board');
    expect(asked).toEqual([
      [7, undefined],
      [7, 'board'],
    ]);
  });

  it('says no pay where the page showed none', async () => {
    const { pay: _, ...facts } = JOB.facts;
    const saving = savingIn(freshDb(), () =>
      Promise.resolve({ job: { ...JOB, company: '', facts }, address: ADDRESS }),
    );
    const saved = await saving.save(7);
    if (saved.is !== 'saved') throw new Error('Not saved');
    expect('pay' in saved.job).toBe(false);
    expect(saved.job.company).toBe('');
  });

  it('keeps nothing where nothing on the page read as a job, and logs it', async () => {
    const db = freshDb();
    const lines = logged();
    const saving = savingIn(db, () => Promise.resolve({ address: ADDRESS }));

    expect(await saving.save(7)).toEqual({ is: 'failed', error: ERRORS.jobUnfound });
    expect(await db.records.count()).toBe(0);
    expect(await db.jobs.count()).toBe(0);
    expect(lines.map(([level, message]) => [level, message])).toEqual([
      ['info', 'Side panel: E309, nothing on the page read as a job'],
    ]);
  });

  it('says the page wasn’t read where its script didn’t answer, and logs why', async () => {
    const lines = logged();
    const why = new Error('Nothing answered readPosting. Is that part of fillfree open?');
    const saving = savingIn(freshDb(), () => Promise.reject(why));

    expect(await saving.save(7)).toEqual({ is: 'failed', error: ERRORS.jobUnread });
    // Logged as the redacting logger hands an error on: its name and message, as plain data.
    expect(lines).toEqual([
      [
        'warn',
        'Side panel: E310, the page didn’t read its job',
        [expect.objectContaining({ message: why.message })],
      ],
    ]);
  });

  it('says the job wasn’t saved where it couldn’t be kept, and logs why', async () => {
    const db = freshDb();
    const lines = logged();
    const saving = savingIn(db, () => Promise.resolve({ job: JOB, address: ADDRESS }));
    db.close();

    expect(await saving.save(7)).toEqual({ is: 'failed', error: ERRORS.jobUnsaved });
    expect(lines).toEqual([
      [
        'warn',
        'Side panel: E164, a job read from its page wasn’t kept',
        [expect.objectContaining({ name: 'DatabaseClosedError' })],
      ],
    ]);
  });

  it('finds the job kept from the address alone, from any list it’s open in', async () => {
    const db = freshDb();
    const saving = savingIn(db, () => Promise.resolve({ job: JOB, address: ADDRESS }));
    const list = 'https://www.linkedin.com/jobs/search/?currentJobId=4100000000&keywords=officer';
    expect(await saving.keptAt(list)).toBeUndefined();

    const saved = await saving.save(7);

    expect(await saving.keptAt(list)).toBe(saved.is === 'saved' ? saved.job.id : 'unsaved');
    expect(await saving.keptAt('https://www.linkedin.com/jobs/view/4100000001/')).toBeUndefined();
  });
});
