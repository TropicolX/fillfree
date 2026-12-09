import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { RecordsRepository } from '../tracker/records-repository';
import { AtCap, pressUnderCap } from './cap';
import { QueueRepository } from './queue-repository';

/* The daily cap across the queue's runs, over a database of its own and made-up applications. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const TODAY = 1_000_000;

/** A database with `running` applications under way, each in its tab. */
async function queueOf(running: number) {
  const db = new AppDb(crypto.randomUUID());
  opened.push(db);
  const queue = new QueueRepository(db);
  const added = await queue.add(
    Array.from({ length: running }, (_, index) => ({
      address: `https://job-boards.greenhouse.io/northwind/jobs/${String(index + 1)}`,
      title: `Fleet Planner ${String(index + 1)}`,
    })),
  );
  for (const [index, item] of added.entries()) {
    await queue.start(item.id, { tabId: 40 + index, windowId: 7 }, TODAY);
  }
  return { db, queue, ids: added.map(({ id }) => id) };
}

describe('the daily cap across the queue’s runs', () => {
  it('lets two runs at once send only what the cap has room for', async () => {
    const { db, queue, ids } = await queueOf(2);

    const presses = await Promise.allSettled(
      ids.map((id) => pressUnderCap(db, id, { at: TODAY + 5, since: TODAY, cap: 1 })),
    );

    expect(presses.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(presses.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: expect.any(AtCap) as unknown,
    });
    const pressed = (await queue.inState('running')).filter(({ pressedAt }) => pressedAt);
    expect(pressed).toHaveLength(1);
  });

  it('counts a press still unclear, paused for the person, and not one that’s over', async () => {
    const { db, queue, ids } = await queueOf(3);
    const [unclear, over, next] = ids;
    if (unclear === undefined || over === undefined || next === undefined) throw new Error();
    // Pressed, and the page never said whether it went: paused for the person to say.
    await pressUnderCap(db, unclear, { at: TODAY + 1, since: TODAY, cap: 3 });
    await queue.pause(unclear, 'submit-unclear');
    // Pressed and sent: over, and in the tracker's count.
    await pressUnderCap(db, over, { at: TODAY + 2, since: TODAY, cap: 3 });
    await new RecordsRepository(db).keep({
      address: 'https://job-boards.greenhouse.io/northwind/jobs/2',
      title: 'Fleet Planner 2',
      by: 'agent',
      stage: 'applied',
      sentAt: TODAY + 3,
    });
    await queue.end(over, 'sent');

    // The unclear one and the sent one make 2: room for one more under 3, and none under 2.
    await expect(pressUnderCap(db, next, { at: TODAY + 4, since: TODAY, cap: 2 })).rejects.toThrow(
      AtCap,
    );
    await pressUnderCap(db, next, { at: TODAY + 5, since: TODAY, cap: 3 });
    expect((await queue.get(next))?.pressedAt).toBe(TODAY + 5);
  });

  it('counts what was sent today and what’s under way, and nothing from before today', async () => {
    const { db, queue, ids } = await queueOf(3);
    const [first, second, third] = ids;
    if (first === undefined || second === undefined || third === undefined) throw new Error();
    const records = new RecordsRepository(db);
    await records.keep({
      address: 'https://job-boards.greenhouse.io/northwind/jobs/90',
      title: 'Sent today',
      by: 'agent',
      stage: 'applied',
      sentAt: TODAY + 1,
    });
    await records.keep({
      address: 'https://job-boards.greenhouse.io/northwind/jobs/91',
      title: 'Sent yesterday',
      by: 'agent',
      stage: 'applied',
      sentAt: TODAY - 1,
    });
    await pressUnderCap(db, first, { at: TODAY + 2, since: TODAY, cap: 3 });

    // One sent today and one under way leave room for one more under 3, and not two.
    await pressUnderCap(db, second, { at: TODAY + 3, since: TODAY, cap: 3 });
    await expect(pressUnderCap(db, third, { at: TODAY + 4, since: TODAY, cap: 3 })).rejects.toThrow(
      AtCap,
    );

    expect((await queue.get(third))?.pressedAt).toBeUndefined();
  });
});
