import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { QueueRepository } from './queue-repository';
import { turnOffIfDone } from './switch';

/* Turning the queue off once nothing's left, over a database of its own. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

describe('turning the queue off once nothing’s left', () => {
  it('keeps it on where a job was added after the runner found nothing left', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const settings = new SettingsRepository(db);
    const queue = new QueueRepository(db);
    await settings.set('queueOn', true);
    // The runner's look found nothing waiting; then the person added a job.
    await queue.add([
      { address: 'https://job-boards.greenhouse.io/northwind/jobs/7', title: 'Fleet Planner' },
    ]);

    expect(await turnOffIfDone(db)).toBe(false);
    expect(await settings.get('queueOn')).toBe(true);
  });

  it('turns it off where nothing is waiting or under way, whatever is paused or over', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const settings = new SettingsRepository(db);
    const queue = new QueueRepository(db);
    await settings.set('queueOn', true);
    const [paused, over] = await queue.add([
      { address: 'https://job-boards.greenhouse.io/northwind/jobs/7', title: 'Fleet Planner' },
      { address: 'https://job-boards.greenhouse.io/northwind/jobs/8', title: 'Harbour Pilot' },
    ]);
    if (paused === undefined || over === undefined) throw new Error('Nothing was added.');
    await queue.pause(paused.id, 'bot-check');
    await queue.end(over.id, 'sent');

    expect(await turnOffIfDone(db)).toBe(true);
    expect(await settings.get('queueOn')).toBe(false);
  });
});
