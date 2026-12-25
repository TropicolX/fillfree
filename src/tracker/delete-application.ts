import { isByHand } from '../calendars/interviews-by-hand';
import type { KeptInterview } from '../calendars/kept-interviews';
import { unstarted, type QueueItem } from '../queue/item';
import { QueueRepository } from '../queue/queue-repository';
import type { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import type { ApplicationRecord } from './record';
import { heldOver, sameApplication, sentByAgent, sentOf } from './records-repository';

/*
 * Deleting an application, and putting it back whole (DESIGN 7, "An application's page"). A job
 * waiting in the queue for it goes and comes back with it, so nothing is sent for a job they
 * deleted; one fillfree sent still counts toward its daily cap (SPEC 4.9); its interviews, still in
 * the person's calendar, stay on the Interviews page, on no application; and those they added to it
 * themselves, which are nowhere else, go and come back with it.
 */

/** How long a deleted send is kept: past the end of the day it was sent on, on any clock. */
const COUNTED_FOR = 2 * 24 * 60 * 60 * 1000;

/** What went with an application deleted, for Undo to put back. */
export interface Deleted {
  record: ApplicationRecord;
  /** Its job in the queue, where it waited there. */
  queued: readonly QueueItem[];
  /** The interviews that were on it, and whether the person put each there. */
  interviews: readonly Pick<KeptInterview, 'uid' | 'chosen'>[];
  /** Those the person added to it themselves. */
  byHand: readonly KeptInterview[];
}

/** Whether a queued job is the application's: by the job, or by its page on the board. */
const isFor = (item: QueueItem, { jobId, address }: ApplicationRecord) =>
  (jobId !== undefined && item.jobId === jobId) ||
  (address !== undefined && sameApplication(item.address, address));

/**
 * Deletes an application, and takes its job out of the queue where fillfree hasn't started on it.
 * Where it has, nothing changes, as its run would only put the application back.
 */
export function deleteApplication(
  db: AppDb,
  id: string,
  now = Date.now,
): Promise<Deleted | 'started' | 'gone'> {
  return db.transaction('rw', db.records, db.queue, db.settings, db.interviews, async () => {
    const record = await db.records.get(id);
    if (record === undefined) return 'gone';
    const queued = await db.queue
      .filter((item) => item.state !== 'ended' && isFor(item, record))
      .toArray();
    if (!queued.every(unstarted)) return 'started';
    await db.queue.bulkDelete(queued.map((item) => item.id));
    await db.records.delete(id);
    const on = await db.interviews.where('recordId').equals(id).toArray();
    const byHand = on.filter(isByHand);
    await db.interviews.bulkDelete(byHand.map(({ uid }) => uid));
    const interviews: Pick<KeptInterview, 'uid' | 'chosen'>[] = [];
    await db.interviews
      .where('recordId')
      .equals(id)
      .modify((each) => {
        interviews.push({ uid: each.uid, chosen: each.chosen });
        delete each.recordId;
        delete each.chosen;
        // It's been on an application, so the day's totals don't count it again on the next one.
        if (each.dismissed !== true) each.counted = true;
      });
    const { sentAt } = record;
    if (sentAt !== undefined && sentByAgent(record)) {
      await new SettingsRepository(db).update('deletedSends', (kept) => [
        ...kept.filter((at) => at > now() - COUNTED_FOR),
        sentAt,
      ]);
    }
    return { record, queued, interviews, byHand };
  });
}

/**
 * Puts a deleted application back as it was, and its job back in its place in the queue. Where
 * its page has one again, as a form still open makes one, theirs comes back with what that one
 * knows since: one application a page. Its interviews go back on it, but for one put on another
 * application meanwhile.
 */
export function putBackApplication(
  db: AppDb,
  { record, queued, interviews, byHand }: Deleted,
): Promise<void> {
  return db.transaction('rw', db.records, db.queue, db.settings, db.interviews, async () => {
    if ((await db.records.get(record.id)) !== undefined) return;
    const since =
      record.address === undefined
        ? undefined
        : await db.records.where('address').equals(record.address).first();
    if (since !== undefined) {
      await db.records.delete(since.id);
      await db.interviews.where('recordId').equals(since.id).modify({ recordId: record.id });
    }
    await db.records.add(since === undefined ? record : knowing(record, since));
    const queue = new QueueRepository(db);
    for (const item of queued) await queue.putBack(item);
    for (const { uid, chosen } of interviews) {
      const row = await db.interviews.get(uid);
      if (row !== undefined && row.recordId === undefined)
        await db.interviews.update(uid, { recordId: record.id, chosen });
    }
    await db.interviews.bulkPut(byHand);
    if (sentByAgent(record)) {
      // Counted by its record again, so once.
      await new SettingsRepository(db).update('deletedSends', (kept) => {
        const at = kept.findIndex((each) => each === record.sentAt);
        return kept.filter((_, index) => index !== at);
      });
    }
  });
}

/** An application with what one made for its page since knows: what its form held, and its send. */
const knowing = (record: ApplicationRecord, since: ApplicationRecord): ApplicationRecord => ({
  ...record,
  ...heldOver(record, since),
  ...(record.sentAt === undefined && since.sentAt !== undefined
    ? { stage: since.stage, ...sentOf(since) }
    : {}),
  totalled: { ...since.totalled, ...record.totalled },
});
