import type { AppDb } from '../storage/db';
import { RecordsRepository } from '../tracker/records-repository';
import { QueueRepository } from './queue-repository';

/*
 * The daily cap across the queue's runs (SPEC 4.9). Each run's policy reads today's
 * count as it starts, so two runs at once could each see room for one more. So a
 * queued run's submit is counted and kept in one transaction with today's sends and the presses
 * not yet over: a second press waits for the first, counts it, and stops at the cap.
 */

/** The day's cap was reached by the time a submit was to be pressed: it isn't pressed. */
export class AtCap extends Error {
  override name = 'AtCap';
}

/**
 * Keeps that an application's submit is about to be pressed, where today's sends and the presses
 * under way leave room under the cap; otherwise throws `AtCap` and keeps nothing. A press whose
 * record of being sent is written but whose row is still running counts twice for a moment,
 * which can only hold a submit for the person, never send one past the cap.
 */
export function pressUnderCap(
  db: AppDb,
  id: string,
  { at, since, cap }: { at: number; since: number; cap: number },
): Promise<void> {
  return db.transaction('rw', db.records, db.queue, db.settings, async () => {
    const sent = await new RecordsRepository(db).sentByAgentSince(since);
    // Every other press today not yet over: one running, and one paused or sent back whose
    // outcome is unclear, as it may have gone. One that's over and sent is in
    // the tracker's count, and one refused was never pressed.
    const underWay = await db.queue
      .filter((item) => item.id !== id && item.state !== 'ended' && (item.pressedAt ?? -1) >= since)
      .count();
    if (sent + underWay >= cap) {
      throw new AtCap(`Today’s limit of ${String(cap)} applications sent is reached.`);
    }
    await new QueueRepository(db).learned(id, { pressedAt: at });
  });
}
