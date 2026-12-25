import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { BY_HAND } from '../calendars/interviews-by-hand';
import { KeptInterviews, type KeptInterview } from '../calendars/kept-interviews';
import { QueueRepository } from '../queue/queue-repository';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { Totals } from '../totals/totals';
import { deleteApplication, putBackApplication, type Deleted } from './delete-application';
import { RecordsRepository } from './records-repository';

/* Deleting an application and putting it back, over a database of made-up applications. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = 30 * DAY;
const PAGE = 'https://job-boards.greenhouse.io/northwind/jobs/1';

/** A database with one application, saved at its posting, with a note and a step. */
async function kept() {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  let at = NOW;
  const records = new RecordsRepository(db, { now: () => at });
  const { id } = await records.keep({ address: PAGE, title: 'Fleet Planner', jobId: 'job-1' });
  await records.note(id, 'Ask Ama about the depot.');
  await records.add(id, 'steps', { words: 'Send the portfolio', at });
  return {
    db,
    records,
    queue: new QueueRepository(db),
    settings: new SettingsRepository(db),
    id,
    clock: (to: number) => {
      at = to;
    },
  };
}

/** An interview in a calendar, as it's kept. */
const interview = (uid: string, more: Partial<KeptInterview>): KeptInterview => ({
  uid,
  calendarId: 'work',
  title: 'Interview',
  start: NOW + DAY,
  end: NOW + DAY + 1,
  place: '',
  people: [],
  foundAt: NOW,
  ...more,
});

/** What a delete took off, where it did. */
async function taken(db: AppDb, id: string, now = NOW): Promise<Deleted> {
  const deleted = await deleteApplication(db, id, () => now);
  if (typeof deleted === 'string') throw new Error(`Not deleted: ${deleted}.`);
  return deleted;
}

describe('deleting an application', () => {
  it('takes it off, and Undo puts it back whole, once', async () => {
    const { db, records, id } = await kept();
    const before = await records.get(id);

    const deleted = await taken(db, id);
    expect(await records.list()).toEqual([]);

    await putBackApplication(db, deleted);
    await putBackApplication(db, deleted);
    expect(await records.list()).toEqual([before]);
  });

  it('changes nothing for one already gone', async () => {
    const { db, id } = await kept();
    await taken(db, id);
    expect(await deleteApplication(db, id)).toBe('gone');
  });

  it('takes its job out of the queue, by the job or its page, and Undo puts it back in its place', async () => {
    const { db, queue, id } = await kept();
    const [byJob, other, byPage] = await queue.add([
      { address: 'https://jobs.lever.co/brightwater/9', title: 'Fleet Planner', jobId: 'job-1' },
      { address: 'https://jobs.lever.co/brightwater/2', title: 'Harbour Pilot', jobId: 'job-2' },
      { address: `${PAGE}?utm_source=feed`, title: 'Fleet Planner' },
    ]);

    const deleted = await taken(db, id);
    expect(await queue.all()).toEqual([other]);

    await putBackApplication(db, deleted);
    expect(await queue.all()).toEqual([byJob, other, byPage]);
  });

  it('stays where fillfree has started on it in the queue, and goes once that’s over', async () => {
    const { db, records, queue, id } = await kept();
    const [item] = await queue.add([{ address: PAGE, title: 'Fleet Planner' }]);
    if (item === undefined) throw new Error('Not queued.');
    await queue.start(item.id, { tabId: 40, windowId: 7 }, NOW);

    expect(await deleteApplication(db, id)).toBe('started');
    await queue.pause(item.id, 'asked');
    expect(await deleteApplication(db, id)).toBe('started');
    // Sent back to wait its turn, its form has been opened all the same.
    await queue.carryOn(item.id);
    expect(await deleteApplication(db, id)).toBe('started');
    expect(await records.get(id)).toBeDefined();

    const over = await queue.end(item.id, 'skipped');
    await taken(db, id);
    expect(await queue.all()).toEqual([over]);
  });

  it('leaves what fillfree sent counted toward the day’s cap, once with it back', async () => {
    const { db, records, settings, id } = await kept();
    await records.keep({ address: PAGE, title: 'Fleet Planner', by: 'agent', sentAt: NOW });
    expect(await records.sentByAgentSince(NOW)).toBe(1);

    const deleted = await taken(db, id);
    expect(await records.sentByAgentSince(NOW)).toBe(1);
    expect(await records.sentByAgentSince(NOW + 1)).toBe(0);

    await putBackApplication(db, deleted);
    expect(await records.sentByAgentSince(NOW)).toBe(1);
    expect(await settings.get('deletedSends')).toEqual([]);
  });

  it('counts nothing toward the cap for one the person sent, and forgets a deleted send after two days', async () => {
    const { db, records, settings, id, clock } = await kept();
    await records.move(id, 'applied');
    await taken(db, id);
    expect(await settings.get('deletedSends')).toEqual([]);

    const sent = async (at: number) => {
      clock(at);
      const input = { address: PAGE, title: 'Fleet Planner', by: 'agent', sentAt: at } as const;
      const record = await records.keep(input);
      await taken(db, record.id, at);
    };
    await sent(NOW);
    await sent(NOW + DAY);
    expect(await settings.get('deletedSends')).toEqual([NOW, NOW + DAY]);
    await sent(NOW + 2 * DAY);
    expect(await settings.get('deletedSends')).toEqual([NOW + DAY, NOW + 2 * DAY]);
  });

  it('comes back with what one made for its page since knows, one application a page', async () => {
    const { db, records, id } = await kept();
    await records.keepAnswered(
      { address: PAGE, title: 'Fleet Planner' },
      { question: 'Notice period', answer: 'A month' },
    );
    const deleted = await taken(db, id);
    await records.keepAnswered(
      { address: PAGE, title: 'Fleet Planner' },
      { question: 'Start date', answer: 'In May' },
    );
    await records.sentByThem(PAGE);

    await putBackApplication(db, deleted);
    expect(await records.list()).toMatchObject([
      {
        id,
        notes: 'Ask Ama about the depot.',
        steps: [{ words: 'Send the portfolio' }],
        answers: [{ question: 'Notice period' }, { question: 'Start date' }],
        stage: 'applied',
        sentAt: NOW,
        sentBy: 'person',
        totalled: { sent: true },
      },
    ]);
  });

  it('leaves its interviews on no application, and Undo puts back each not moved since', async () => {
    const { db, records, id } = await kept();
    const { id: other } = await records.keep({ address: `${PAGE}2`, title: 'Harbour Pilot' });
    const rows = {
      chosen: interview('chosen', { recordId: id, chosen: true, remember: 'Bring the plan' }),
      dismissed: interview('dismissed', { recordId: id, dismissed: true }),
      elsewhere: interview('elsewhere', { recordId: other, chosen: true }),
      found: interview('found', { recordId: id }),
      moved: interview('moved', { recordId: id }),
    };
    await db.interviews.bulkAdd(Object.values(rows));

    const deleted = await taken(db, id);
    expect(await db.interviews.toArray()).toEqual([
      interview('chosen', { remember: 'Bring the plan', counted: true }),
      interview('dismissed', { dismissed: true }),
      rows.elsewhere,
      interview('found', { counted: true }),
      interview('moved', { counted: true }),
    ]);
    await new KeptInterviews(db, new Totals(db)).choose('moved', other);

    await putBackApplication(db, deleted);
    expect(await db.interviews.toArray()).toEqual([
      { ...rows.chosen, counted: true },
      rows.dismissed,
      rows.elsewhere,
      { ...rows.found, counted: true },
      { ...rows.moved, recordId: other, chosen: true, counted: true },
    ]);
    // On an application before, so none is new to the day's totals.
    expect(await db.totals.toArray()).toEqual([]);
  });

  it('takes along the interviews they added to it themselves, and Undo puts them back whole', async () => {
    const { db, id } = await kept();
    const theirs = interview('theirs', {
      recordId: id,
      calendarId: BY_HAND,
      ready: ['posting'],
      counted: true,
    });
    await db.interviews.add(theirs);

    const deleted = await taken(db, id);
    expect(await db.interviews.toArray()).toEqual([]);
    await putBackApplication(db, deleted);
    expect(await db.interviews.toArray()).toEqual([theirs]);
  });

  it('brings along an interview put on the one made for its page since', async () => {
    const { db, records, id } = await kept();
    const deleted = await taken(db, id);
    const since = await records.keep({ address: PAGE, title: 'Fleet Planner' });
    await db.interviews.add(interview('late', { recordId: since.id, chosen: true }));

    await putBackApplication(db, deleted);
    expect(await db.interviews.toArray()).toEqual([
      interview('late', { recordId: id, chosen: true }),
    ]);
  });

  it('comes back with no page, where it was added by hand with none', async () => {
    const { db, records } = await kept();
    const added = await records.addByHand({ title: 'Deckhand', stage: 'saved' });
    if (!('added' in added)) throw new Error('Not added.');
    const deleted = await taken(db, added.added.id);
    await putBackApplication(db, deleted);
    expect(await records.get(added.added.id)).toEqual(added.added);
  });
});
