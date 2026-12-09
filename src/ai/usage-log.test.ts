import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDb } from '../storage/db';
import { KEEP_MS, UsageEntry, UsageLog } from './usage-log';

let db: AppDb;
let now: number;
let log: UsageLog;

beforeEach(() => {
  db = new AppDb(crypto.randomUUID());
  now = Date.UTC(2026, 10, 28);
  log = new UsageLog(db, () => now);
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

const request = (connectionId: string, outcome: 'ok' | 'rate-limit' | 'quota' = 'ok') => ({
  connectionId,
  kind: 'gemini' as const,
  model: outcome === 'ok' ? 'gemini-flash' : '',
  task: 'tailor resume',
  inputTokens: outcome === 'ok' ? 1_200 : 0,
  outputTokens: outcome === 'ok' ? 300 : 0,
  outcome,
});

describe('the usage log', () => {
  it('lists requests newest first', async () => {
    await log.record(request('free'));
    now += 1_000;
    await log.record(request('free', 'rate-limit'));

    expect((await log.recent(0)).map((entry) => entry.outcome)).toEqual(['rate-limit', 'ok']);
    expect((await log.recent(0, 1)).map((entry) => entry.outcome)).toEqual(['rate-limit']);
  });

  it('lists only requests since the time asked for, though older ones are still stored', async () => {
    await log.record(request('free'));
    now += 1_000;
    await log.record(request('free', 'quota'));
    // Nothing has been recorded since, so nothing has cleared the first one out.
    now += KEEP_MS;

    expect((await log.recent(now - KEEP_MS)).map((entry) => entry.outcome)).toEqual(['quota']);
    expect(await log.recent(now)).toEqual([]);
  });

  it('forgets requests older than 90 days when it records a new one', async () => {
    await log.record(request('free'));
    now += KEEP_MS + 1;
    await log.record(request('free', 'quota'));

    expect((await log.recent(0)).map((entry) => entry.outcome)).toEqual(['quota']);
  });

  it("sums each connection's requests, tokens and failures since a time", async () => {
    await log.record(request('old'));
    const since = (now += 1_000);
    await log.record(request('free'));
    await log.record(request('free'));
    await log.record(request('free', 'rate-limit'));
    await log.record(request('key', 'quota'));

    expect(await log.summary(since)).toEqual([
      {
        connectionId: 'free',
        kind: 'gemini',
        requests: 3,
        inputTokens: 2_400,
        outputTokens: 600,
        failures: { 'rate-limit': 1 },
      },
      {
        connectionId: 'key',
        kind: 'gemini',
        requests: 1,
        inputTokens: 0,
        outputTokens: 0,
        failures: { quota: 1 },
      },
    ]);
  });

  it('keeps the application a request was for, where it was one, and none where it wasn’t', async () => {
    const application = {
      address: 'https://job-boards.greenhouse.io/northwind/jobs/4417702',
      title: 'Fleet Planner at Northwind',
    };
    await log.record({ ...request('free'), task: 'apply', application });
    await log.record(request('free'));

    const kept = await log.recent(0);
    expect(kept.map((entry) => entry.application)).toEqual([undefined, application]);
    // As a backup reads it back, too.
    expect(kept.map((entry) => UsageEntry.parse(entry).application)).toEqual([
      undefined,
      application,
    ]);
  });

  it('counts each application’s requests since a time, by its page, the one worked on last first', async () => {
    const northwind = {
      address: 'https://job-boards.greenhouse.io/northwind/jobs/4417702',
      title: '',
    };
    const harbour = { address: 'https://careers.harbour.example/apply', title: 'Deckhand' };
    await log.record({ ...request('free'), application: northwind });
    now += 1_000;
    await log.record({ ...request('free'), application: harbour });
    now += 1_000;
    await log.record(request('free'));
    await log.record({
      ...request('free', 'rate-limit'),
      application: { ...northwind, title: 'Fleet Planner at Northwind' },
    });

    expect(await log.applications(0)).toEqual([
      { ...northwind, title: 'Fleet Planner at Northwind', requests: 2, last: now },
      { ...harbour, requests: 1, last: now - 1_000 },
    ]);
    expect(await log.applications(now)).toEqual([
      { ...northwind, title: 'Fleet Planner at Northwind', requests: 1, last: now },
    ]);
  });
});
