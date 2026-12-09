import type { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';

/*
 * Turning the agent's queue off once nothing's left. The runner decides there's
 * nothing left from what it read during a look, and the person can add jobs, or press Start, in
 * the meantime. So the queue is counted again and turned off in one transaction over the queue
 * and the settings: an add or a Start lands wholly before it, and keeps the queue on, or wholly
 * after it, and stands.
 */

/** Turns the queue off where nothing in it is waiting or under way; says whether it did. */
export function turnOffIfDone(db: AppDb): Promise<boolean> {
  return db.transaction('rw', db.queue, db.settings, async () => {
    const left = await db.queue.where('state').anyOf(['waiting', 'running']).count();
    if (left > 0) return false;
    await new SettingsRepository(db).set('queueOn', false);
    return true;
  });
}
