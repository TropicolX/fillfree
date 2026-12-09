import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDb } from '../../storage/db';
import { SettingsRepository } from '../../storage/settings';
import { RecordsRepository } from '../../tracker/records-repository';
import { agentPolicy } from './agent-policy';

/* The agent's policy for a run, from made-up settings and records. */

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

const NOON = new Date(2026, 11, 2, 12, 0);
const at = (hours: number) => new Date(2026, 11, 2, hours, 0).getTime();

describe('the agent’s policy for a run', () => {
  it('is "review before submit", with a cap of 10, until the person sets it', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);

    expect(await agentPolicy(new SettingsRepository(db), new RecordsRepository(db), NOON)).toEqual({
      mode: 'review-before-submit',
      dailyCap: 10,
      sentToday: 0,
    });
  });

  it('goes by the person’s mode and cap, counting what the agent sent since the start of their day', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    const settings = new SettingsRepository(db);
    const records = new RecordsRepository(db);
    await settings.set('agentMode', 'auto-submit');
    await settings.set('agentDailyCap', 3);
    // A cap is from 1 to 50 a day: anything else is refused, and the one set stays.
    await expect(settings.set('agentDailyCap', 0)).rejects.toThrow();
    await expect(settings.set('agentDailyCap', 51)).rejects.toThrow();
    const board = (job: number) => `https://job-boards.greenhouse.io/northwind/jobs/${String(job)}`;
    await records.keep({ address: board(1), title: 'Today', by: 'agent', sentAt: at(9) });
    await records.keep({ address: board(2), title: 'Today', by: 'agent', sentAt: at(0) });
    await records.keep({ address: board(3), title: 'Yesterday', by: 'agent', sentAt: at(-1) });
    await records.keep({ address: board(4), title: 'By hand', by: 'panel', sentAt: at(10) });
    await records.keep({ address: board(5), title: 'Not sent', by: 'agent' });

    expect(await agentPolicy(settings, records, NOON)).toEqual({
      mode: 'auto-submit',
      dailyCap: 3,
      sentToday: 2,
    });
  });
});
