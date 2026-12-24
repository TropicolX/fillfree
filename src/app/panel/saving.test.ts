import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { ProviderError } from '../../ai/errors';
import { NoRouteError } from '../../ai/run-task';
import { ERRORS } from '../../errors/errors';
import type { ModelPlaceAndPay } from '../../jobs/place-and-pay';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { JobOnPage } from '../../page/posting/job';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import { saveRead, savingIn } from './saving';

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
        stage: 'saved',
        made: { jobId: record?.jobId },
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
    // Kept, it's named by its title alone.
    expect(await saving.keptAt(ADDRESS)).toEqual({
      id: saved.job.id,
      title: 'Second Officer',
      stage: 'saved',
    });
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

  it('logs each way it fails under whoever asked', async () => {
    const lines = logged();
    const saved = await saveRead(
      freshDb(),
      () => Promise.resolve({ address: ADDRESS }),
      'Save menu',
    );
    expect(saved).toEqual({ is: 'failed', error: ERRORS.jobUnfound });
    expect(lines.map(([level, message]) => [level, message])).toEqual([
      ['info', 'Save menu: E309, nothing on the page read as a job'],
    ]);
  });

  describe('with the place and pay their AI reads where the page gave none', () => {
    const UNPLACED: JobOnPage = {
      ...JOB,
      place: '',
      facts: {},
      parts: [
        {
          headings: ['About the job'],
          lines: ['Keep the night watch from Rotterdam.', 'Pay: €60.000 – €70.000 per year.'],
        },
      ],
    };
    const READ: ModelPlaceAndPay = {
      places: [{ place: 'Rotterdam', passage: 'the night watch from Rotterdam' }],
      pays: [
        {
          currency: 'EUR',
          lowest: 60_000,
          highest: 70_000,
          per: 'year',
          passage: 'Pay: €60.000 – €70.000 per year',
        },
      ],
    };

    it('keeps the job with them, and says them', async () => {
      const db = freshDb();
      const saving = savingIn(
        db,
        () => Promise.resolve({ job: UNPLACED, address: ADDRESS }),
        () => Promise.resolve(READ),
      );

      const saved = await saving.save(7);

      if (saved.is !== 'saved') throw new Error('Not saved');
      const pay = { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' };
      expect(saved.job).toMatchObject({ place: 'Rotterdam', pay });
      expect(await db.jobs.toArray()).toEqual([
        expect.objectContaining({ place: 'Rotterdam', pay }),
      ]);
    });

    it('keeps what an earlier save found as it’s saved again, asking only for the rest', async () => {
      const db = freshDb();
      const read = () => Promise.resolve({ job: UNPLACED, address: ADDRESS });
      const pay = { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' as const };
      let asked = 0;
      const down = () => {
        asked += 1;
        return Promise.reject(new ProviderError('unavailable', 'The model was removed.'));
      };

      await savingIn(db, read, () => Promise.resolve({ ...READ, pays: [] })).save(7);
      const again = await savingIn(db, read, down).save(7);

      expect(asked).toBe(1);
      expect(again).toMatchObject({ is: 'saved', job: { place: 'Rotterdam' } });
      await savingIn(db, read, () => Promise.resolve(READ)).save(7);
      const later = await savingIn(db, read, down).save(7);

      expect(asked).toBe(1);
      expect(later).toMatchObject({ is: 'saved', job: { place: 'Rotterdam', pay } });
      expect(await db.jobs.toArray()).toEqual([
        expect.objectContaining({ place: 'Rotterdam', pay }),
      ]);
      // What the page shows now goes before what was kept, which fills only what it doesn't.
      const shown = { ...pay, min: 65_000 };
      const showing = (job: JobOnPage) =>
        savingIn(db, () => Promise.resolve({ job, address: ADDRESS }), down).save(7);
      expect(await showing({ ...UNPLACED, place: 'Port of Rotterdam' })).toMatchObject({
        job: { place: 'Port of Rotterdam', pay },
      });
      expect(await showing({ ...UNPLACED, facts: { pay: shown } })).toMatchObject({
        job: { place: 'Port of Rotterdam', pay: shown },
      });
      expect(asked).toBe(1);
    });

    it('says the job wasn’t saved where what’s kept can’t be read, as without their AI', async () => {
      const db = freshDb();
      const lines = logged();
      const saving = savingIn(
        db,
        () => Promise.resolve({ job: UNPLACED, address: ADDRESS }),
        () => Promise.resolve(READ),
      );
      db.close();

      expect(await saving.save(7)).toEqual({ is: 'failed', error: ERRORS.jobUnsaved });
      expect(lines.map(([level, message]) => [level, message])).toEqual([
        ['warn', 'Side panel: E164, a job read from its page wasn’t kept'],
      ]);
    });

    it('keeps the job without them where no AI of theirs can read it, and logs why', async () => {
      const lines = logged();
      const saved = await saveRead(
        freshDb(),
        () => Promise.resolve({ job: UNPLACED, address: ADDRESS }),
        'Save menu',
        () => Promise.reject(new NoRouteError('none-connected')),
      );

      expect(saved).toMatchObject({ is: 'saved', job: { place: '' } });
      expect(lines.map(([level, message]) => [level, message])).toEqual([
        ['info', 'Save menu: no AI of theirs read its place and pay (none-connected)'],
      ]);
    });

    it('keeps the job without them where their AI failed, and logs why', async () => {
      const lines = logged();
      const why = new ProviderError('unavailable', 'The model was removed.');
      const saving = savingIn(
        freshDb(),
        () => Promise.resolve({ job: UNPLACED, address: ADDRESS }),
        () => Promise.reject(why),
      );

      const saved = await saving.save(7);

      expect(saved).toMatchObject({ is: 'saved', job: { place: '' } });
      expect(saved.is === 'saved' && 'pay' in saved.job).toBe(false);
      expect(lines).toEqual([
        [
          'warn',
          'Side panel: their AI didn’t read its place and pay, kept without them',
          [expect.objectContaining({ message: why.message })],
        ],
      ]);
    });
  });

  it('finds the job kept from the address alone, by name and where it stands, from any list it’s open in', async () => {
    const db = freshDb();
    const saving = savingIn(db, () => Promise.resolve({ job: JOB, address: ADDRESS }));
    const list = 'https://www.linkedin.com/jobs/search/?currentJobId=4100000000&keywords=officer';
    expect(await saving.keptAt(list)).toBeUndefined();

    const saved = await saving.save(7);

    if (saved.is !== 'saved') throw new Error('Not saved');
    expect(await saving.keptAt(list)).toEqual({
      id: saved.job.id,
      title: 'Second Officer',
      company: 'Brightwater Ports',
      stage: 'saved',
    });
    // Moved on the board since, it stands where they moved it.
    await new RecordsRepository(db).move(saved.job.id, 'interviewing');
    expect(await saving.keptAt(list)).toMatchObject({ stage: 'interviewing' });
    expect(await saving.keptAt('https://www.linkedin.com/jobs/view/4100000001/')).toBeUndefined();
  });

  it('says where a job kept before stands, saved again', async () => {
    const db = freshDb();
    const saving = savingIn(db, () => Promise.resolve({ job: JOB, address: ADDRESS }));
    const records = new RecordsRepository(db);
    const answered = await records.keepAnswered(
      { address: ADDRESS, title: 'Second Officer' },
      { question: 'Why Brightwater?', answer: 'The routes.' },
    );
    await records.move(answered.id, 'applied');

    expect(await saving.save(7)).toMatchObject({
      is: 'saved',
      job: { id: answered.id, stage: 'applied' },
    });
  });

  it('names a job by its listing alone, never by the tab title an answer kept there gave it', async () => {
    const db = freshDb();
    const saving = savingIn(db, () => Promise.resolve({ job: JOB, address: ADDRESS }));
    const answered = await new RecordsRepository(db).keepAnswered(
      { address: ADDRESS, title: '(2) Second Officer | Brightwater Ports | LinkedIn' },
      { question: 'Why Brightwater?', answer: 'The routes.' },
    );

    expect(await saving.keptAt(ADDRESS)).toEqual({ id: answered.id, title: '', stage: 'saved' });
  });
});

describe('keeping what drew them to a job just saved', () => {
  /** A job saved into a fresh database, and the saving that kept it. */
  async function saved() {
    const db = freshDb();
    const saving = savingIn(db, () => Promise.resolve({ job: JOB, address: ADDRESS }));
    const done = await saving.save(7);
    if (done.is !== 'saved') throw new Error('The job wasn’t saved.');
    return { db, saving, id: done.job.id };
  }

  it('keeps it on the job’s application, and takes it off with none', async () => {
    const { db, saving, id } = await saved();
    const records = new RecordsRepository(db);

    expect(
      await saving.keepWhy(id, { drew: ['The people', 'The pay'], line: 'A friend crews there.' }),
    ).toBe(true);
    expect((await records.get(id))?.why).toEqual({
      drew: ['The people', 'The pay'],
      line: 'A friend crews there.',
    });

    expect(await saving.keepWhy(id, undefined)).toBe(true);
    expect((await records.get(id))?.why).toBeUndefined();
  });

  it('keeps as much of a long line as an application holds', async () => {
    const { db, saving, id } = await saved();

    expect(await saving.keepWhy(id, { drew: [], line: `  ${'harbour'.repeat(200)}` })).toBe(true);

    const line = (await new RecordsRepository(db).get(id))?.why?.line ?? '';
    expect(line.length).toBe(1000);
    expect(line.startsWith('harbourharbour')).toBe(true);
  });

  it('says it wasn’t kept where the application is gone, and logs it', async () => {
    const { saving } = await saved();
    const lines = logged();

    expect(await saving.keepWhy('gone', { drew: ['Remote'], line: '' })).toBe(false);
    expect(lines).toEqual([
      ['info', 'Side panel: E165, the application for what drew them was gone', []],
    ]);
  });

  it('says it wasn’t kept where the database refused it, and logs why', async () => {
    const { db, saving, id } = await saved();
    const lines = logged();
    db.close();

    expect(await saving.keepWhy(id, { drew: ['Remote'], line: '' })).toBe(false);
    expect(lines).toEqual([
      [
        'warn',
        'Side panel: E165, what drew them to a job wasn’t kept',
        [expect.objectContaining({ name: 'DatabaseClosedError' })],
      ],
    ]);
  });
});

describe('undoing a save', () => {
  async function saved(db = freshDb()) {
    const saving = savingIn(db, () => Promise.resolve({ job: JOB, address: ADDRESS }));
    const done = await saving.save(7);
    if (done.is !== 'saved') throw new Error('The job wasn’t saved.');
    return { db, unsave: () => saving.unsave?.(done.job), job: done.job };
  }

  it('takes off what the save made', async () => {
    const { db, unsave } = await saved();

    expect(await unsave()).toBe(true);
    expect(await db.records.count()).toBe(0);
    expect(await db.jobs.count()).toBe(0);
  });

  it('takes nothing off where the application was there before the save', async () => {
    const { db } = await saved();
    const again = await saved(db);

    expect(again.job).not.toHaveProperty('made');
    expect(await again.unsave()).toBe(false);
    expect(await db.records.count()).toBe(1);
  });

  it('says it wasn’t undone where the database refused it, and logs why', async () => {
    const { db, unsave } = await saved();
    const lines = logged();
    db.close();

    expect(await unsave()).toBe(false);
    expect(lines).toEqual([
      [
        'warn',
        'Side panel: E193, a save wasn’t undone',
        [expect.objectContaining({ name: 'DatabaseClosedError' })],
      ],
    ]);
  });
});
