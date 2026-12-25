import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { JobsRepository } from '../jobs/jobs-repository';
import type { JobOnPage } from '../page/posting/job';
import { QueueRepository } from '../queue/queue-repository';
import { AppDb } from '../storage/db';
import { RecordsRepository } from './records-repository';
import { savedFor, saveJob, unsaveJob } from './saved-job';

/* Made-up jobs saved from the pages they were on. */

const opened: AppDb[] = [];
function freshDb(): AppDb {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  return db;
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const ADDRESS = 'https://www.linkedin.com/jobs/view/4100000000/';

const JOB: JobOnPage = {
  title: 'Harbour Pilot',
  company: 'Practice Studio',
  place: 'Bergen, Norway',
  facts: { pay: { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' } },
  parts: [{ headings: [], lines: ['Bring ships into Bergen’s harbour safely.'] }],
  from: 'page',
};

const only = async <T>(rows: Promise<T[]>): Promise<T> => {
  const all = await rows;
  expect(all).toHaveLength(1);
  return all[0] as T;
};

describe('a job saved from its page', () => {
  it('is kept as the feed keeps a job, with its posting, and an application at Saved for it', async () => {
    const db = freshDb();

    const { application } = await saveJob(db, { job: JOB, address: ADDRESS });

    const job = await only(db.jobs.toArray());
    expect(job).toMatchObject({
      source: 'page',
      sourceId: ADDRESS,
      listing: ADDRESS,
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      place: 'Bergen, Norway',
      pay: { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' },
    });
    expect(await db.postings.get(job.id)).toMatchObject({
      from: `page|${ADDRESS}`,
      parts: JOB.parts,
    });
    expect(application).toMatchObject({
      address: ADDRESS,
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      jobId: job.id,
      stage: 'saved',
    });
    // Nothing on it was filled yet.
    expect(application.by).toBeUndefined();
    expect(await only(db.records.toArray())).toEqual(application);
  });

  it('saved again is the same job and application, with what was read now', async () => {
    const db = freshDb();
    await saveJob(db, { job: JOB, address: ADDRESS });

    const again = {
      ...JOB,
      place: 'Bergen',
      parts: [{ headings: [], lines: ['Bring ships in.'] }],
    };
    await saveJob(db, { job: again, address: `${ADDRESS}?utm_source=search#top` });

    const job = await only(db.jobs.toArray());
    expect(job.place).toBe('Bergen');
    expect((await db.postings.get(job.id))?.parts).toEqual(again.parts);
    expect((await only(db.records.toArray())).address).toBe(ADDRESS);
  });

  it('is the application its form began, where it’s saved from another of its job’s pages', async () => {
    const db = freshDb();
    const posting = 'https://jobs.lever.co/practice-studio/5d2e8f40-aa13-4b6e-9c3f-0e7d1b2a4c58';
    const records = new RecordsRepository(db);
    const begun = await records.keepAnswered(
      { address: `${posting}/apply`, title: 'Harbour Pilot' },
      { question: 'Why us?', answer: 'The harbour.' },
    );

    const { application, made } = await saveJob(db, { job: JOB, address: posting });

    expect(application).toMatchObject({ id: begun.id, address: `${posting}/apply` });
    expect(application.jobId).toBeDefined();
    // Nothing it made is theirs to undo: the application was there already.
    expect(made).toBeUndefined();
    expect(await savedFor(db, `${posting}/thanks`)).toEqual(application);
    expect(await records.list()).toHaveLength(1);
  });

  it('links an application already kept at its address, which keeps where it stands, its title and company, and who filled it', async () => {
    const db = freshDb();
    const records = new RecordsRepository(db);
    const kept = await records.keep({
      address: ADDRESS,
      title: 'Apply to Practice Studio',
      company: 'Practice Studio AS',
      by: 'panel',
    });
    await records.move(kept.id, 'applied');

    const { application } = await saveJob(db, { job: JOB, address: ADDRESS });

    expect(application).toMatchObject({
      id: kept.id,
      title: 'Apply to Practice Studio',
      company: 'Practice Studio AS',
      stage: 'applied',
      by: 'panel',
      jobId: (await only(db.jobs.toArray())).id,
    });
  });

  it('keeps its address as the tracker does, without its fragment or tracking', async () => {
    const db = freshDb();
    const page = 'https://careers.northwind.example/jobs/fleet-planner';

    const { application } = await saveJob(db, {
      job: { ...JOB, from: 'data' },
      address: `${page}?utm_source=board#apply`,
    });

    expect(application.address).toBe(page);
    expect((await only(db.jobs.toArray())).listing).toBe(page);
  });

  it('cuts words longer than it keeps at a space, and names a long address by its hash', async () => {
    const db = freshDb();
    const title = `Harbour Pilot ${'and Night Watch Officer '.repeat(20)}`.trim();
    const address = `https://careers.northwind.example/jobs/${'a'.repeat(300)}`;

    await saveJob(db, { job: { ...JOB, title }, address });

    const job = await only(db.jobs.toArray());
    expect(job.title.length).toBeLessThanOrEqual(300);
    expect(job.title.endsWith('…')).toBe(true);
    // Cut where a word ends.
    expect(title.startsWith(`${job.title.slice(0, -1)} `)).toBe(true);
    expect(job.sourceId).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(job.listing).toBe(address);
  });

  it('keeps a posting longer than it keeps as none, and the job and its application still', async () => {
    const db = freshDb();
    const lines = Array.from({ length: 6000 }, (_, at) => `Line ${String(at)} of the posting.`);

    await saveJob(db, { job: { ...JOB, parts: [{ headings: [], lines }] }, address: ADDRESS });

    const job = await only(db.jobs.toArray());
    expect((await db.postings.get(job.id))?.parts).toEqual([]);
    expect(await db.records.count()).toBe(1);
  });

  it('joins the same job from the feed, whose own posting stays', async () => {
    const db = freshDb();
    const feed = await new JobsRepository(db).keep({
      source: 'greenhouse',
      sourceId: 'practice-studio/4100',
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      place: 'Bergen, Norway',
      listing: 'https://job-boards.greenhouse.io/practice-studio/jobs/4100',
    });
    const posting = {
      jobId: feed.id,
      from: 'greenhouse|practice-studio/4100',
      stamp: 'a'.repeat(64),
      parts: [{ headings: [], lines: ['The board’s own words.'] }],
    };
    await db.postings.put(posting);

    const { application } = await saveJob(db, { job: JOB, address: ADDRESS });

    const job = await only(db.jobs.toArray());
    expect(job.id).toBe(feed.id);
    expect(job.alsoOn.map(({ source }) => source)).toEqual(['page']);
    expect(await db.postings.get(feed.id)).toEqual(posting);
    expect(application.jobId).toBe(feed.id);
  });

  it('is found from a tab’s address alone: on LinkedIn, from any list it’s open in', async () => {
    const db = freshDb();
    const board = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
    const { application: onLinkedIn } = await saveJob(db, { job: JOB, address: ADDRESS });
    const { application: onBoard } = await saveJob(db, {
      job: { ...JOB, title: 'Deck Officer' },
      address: board,
    });

    const search = 'https://www.linkedin.com/jobs/search/?currentJobId=4100000000&keywords=pilot';
    expect((await savedFor(db, search))?.id).toBe(onLinkedIn.id);
    expect((await savedFor(db, `${board}#app`))?.id).toBe(onBoard.id);
    expect(await savedFor(db, 'https://www.linkedin.com/jobs/view/4100000001/')).toBeUndefined();
  });
});

describe('undoing a save', () => {
  it('takes off its application and its job, with the job’s posting', async () => {
    const db = freshDb();
    const { application, made } = await saveJob(db, { job: JOB, address: ADDRESS });
    expect(made).toEqual({ jobId: application.jobId });

    expect(await unsaveJob(db, application.id, made ?? {})).toBe(true);

    expect(await db.records.count()).toBe(0);
    expect(await db.jobs.count()).toBe(0);
    expect(await db.postings.count()).toBe(0);
  });

  it('leaves a job fillfree had already', async () => {
    const db = freshDb();
    const feed = await new JobsRepository(db).create({
      source: 'greenhouse',
      sourceId: 'practice-studio/4100',
      title: JOB.title,
      company: JOB.company,
      place: JOB.place,
      listing: 'https://job-boards.greenhouse.io/practice-studio/jobs/4100',
    });

    const { application, made } = await saveJob(db, { job: JOB, address: ADDRESS });
    expect(application.jobId).toBe(feed.id);
    expect(made).toEqual({});

    expect(await unsaveJob(db, application.id, made ?? {})).toBe(true);
    expect(await db.records.count()).toBe(0);
    expect((await only(db.jobs.toArray())).id).toBe(feed.id);
  });

  it('has nothing to take off where the application was there already', async () => {
    const db = freshDb();
    await saveJob(db, { job: JOB, address: ADDRESS });

    expect(await saveJob(db, { job: JOB, address: ADDRESS })).not.toHaveProperty('made');
  });

  it('leaves the job where another application is for it', async () => {
    const db = freshDb();
    const { application, made } = await saveJob(db, { job: JOB, address: ADDRESS });
    const other = await new RecordsRepository(db).keep({
      address: 'https://jobs.example/practice-studio/pilot',
      title: JOB.title,
      ...(application.jobId === undefined ? {} : { jobId: application.jobId }),
    });

    expect(await unsaveJob(db, application.id, made ?? {})).toBe(true);

    expect((await only(db.records.toArray())).id).toBe(other.id);
    expect(await db.jobs.count()).toBe(1);
    expect(await db.postings.count()).toBe(1);
  });

  it('takes nothing off once fillfree has started on it in the queue', async () => {
    const db = freshDb();
    const board = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
    const { application, made } = await saveJob(db, { job: JOB, address: board });
    const queue = new QueueRepository(db);
    const [item] = await queue.add([{ address: board, title: JOB.title }]);
    await queue.start(item?.id ?? '', { tabId: 40, windowId: 7 }, Date.now());

    expect(await unsaveJob(db, application.id, made ?? {})).toBe(false);

    expect(await db.records.count()).toBe(1);
    expect(await db.jobs.count()).toBe(1);
  });
});
