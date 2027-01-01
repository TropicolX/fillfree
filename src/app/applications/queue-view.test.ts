import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobsRepository } from '../../jobs/jobs-repository';
import { QueueRepository } from '../../queue/queue-repository';
import { AppDb } from '../../storage/db';
import { RecordsRepository } from '../../tracker/records-repository';
import { queueView } from './queue-view';

/* The queue as the Applications page reads it, over a database of its own and made-up jobs. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

/** What's in the queue, as last read. */
const read = (view: ReturnType<typeof queueView>) => {
  const lined = view.value();
  return typeof lined === 'object' ? lined : undefined;
};

describe('the queue as the page reads it', () => {
  it('is said not to be read while it can’t be, and comes once it can', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    let fails = true;
    const view = queueView(
      { all: () => (fails ? Promise.reject(new Error('Closed.')) : Promise.resolve([])) },
      new JobsRepository(db),
      new RecordsRepository(db),
    );
    const stop = view.subscribe(() => undefined);
    expect(view.value()).toBeUndefined();
    await vi.waitFor(() => {
      expect(view.value()).toBe('unread');
    });
    fails = false;
    await vi.waitFor(() => {
      expect(view.value()).toEqual([]);
    }, 3_000);
    stop();
  });

  it('is every application, the first added first, with its job’s company, read again as it changes', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const jobs = new JobsRepository(db);
    const queue = new QueueRepository(db);
    const job = await jobs.keep({
      source: 'remote-ok',
      sourceId: '7',
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      place: 'Ystad, Sweden',
      listing: 'https://remote-ok.example/jobs/7',
    });
    const view = queueView(queue, jobs, new RecordsRepository(db));
    const stop = view.subscribe(() => undefined);

    await vi.waitFor(() => {
      expect(view.value()).toEqual([]);
    });
    const [first] = await queue.add([
      {
        jobId: job.id,
        address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
        title: 'Fleet Planner',
      },
      { address: 'https://careers.brightwater.example/jobs/9', title: 'Harbour Pilot' },
    ]);
    if (first === undefined) throw new Error('Nothing was added.');
    await queue.start(first.id, { tabId: 41, windowId: 7 }, 2_000);

    await vi.waitFor(() => {
      expect(read(view)?.map(({ item, company }) => [item.title, item.state, company])).toEqual([
        ['Fleet Planner', 'running', 'Northwind Freight'],
        ['Harbour Pilot', 'waiting', undefined],
      ]);
    });
    stop();
  });

  it('gives one ready to submit the answers its record holds, and no other, read again as they change', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const queue = new QueueRepository(db);
    const records = new RecordsRepository(db);
    const view = queueView(queue, new JobsRepository(db), records);
    const stop = view.subscribe(() => undefined);
    const [ready, capped, asked, running] = await queue.add(
      ['ready', 'capped', 'asked', 'running'].map((name) => ({
        address: `https://jobs.lever.co/northwind/${name}/apply`,
        title: 'Fleet Planner',
      })),
    );
    if (!ready || !capped || !asked || !running) throw new Error('Nothing was added.');
    for (const { address } of [ready, capped, asked, running]) {
      await records.keep({
        address,
        title: 'Fleet Planner at Northwind',
        by: 'agent',
        answers: [{ question: 'Why Northwind?', answer: 'The routes.', came: { from: 'new' } }],
      });
    }
    await queue.pause(ready.id, 'ready-to-submit');
    await queue.pause(capped.id, 'daily-cap');
    await queue.pause(asked.id, 'asked');
    await queue.start(running.id, { tabId: 41, windowId: 7 }, 2_000);

    const why = [{ question: 'Why Northwind?', answer: 'The routes.', came: { from: 'new' } }];
    await vi.waitFor(() => {
      expect(read(view)?.map(({ answers }) => answers)).toEqual([why, why, undefined, undefined]);
    });
    await records.keep({
      address: ready.address,
      title: 'Fleet Planner at Northwind',
      by: 'agent',
      answers: [{ question: 'First name', answer: 'Alex', came: { from: 'profile' } }],
    });
    await vi.waitFor(() => {
      expect(read(view)?.[0]?.answers).toEqual([
        { question: 'First name', answer: 'Alex', came: { from: 'profile' } },
      ]);
    });
    stop();
  });

  it('gives one ready to submit the files its record holds too', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const queue = new QueueRepository(db);
    const records = new RecordsRepository(db);
    const view = queueView(queue, new JobsRepository(db), records);
    const stop = view.subscribe(() => undefined);
    const [ready] = await queue.add([
      { address: 'https://jobs.lever.co/northwind/ready/apply', title: 'Fleet Planner' },
    ]);
    if (!ready) throw new Error('Nothing was added.');
    const documents = [
      { kind: 'resume', name: 'linnea-haverkamp.pdf' },
      { kind: 'cover-letter', name: 'Linnea Haverkamp, cover letter, Northwind Freight.pdf' },
    ] as const;
    await records.keep({
      address: ready.address,
      title: 'Fleet Planner at Northwind',
      by: 'agent',
      documents: [...documents],
      answers: [],
    });
    await queue.pause(ready.id, 'ready-to-submit');

    await vi.waitFor(() => {
      expect(read(view)?.[0]).toMatchObject({ answers: [], documents });
    });
    stop();
  });
});
