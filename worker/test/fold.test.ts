import { createScheduledController, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { DAY_MS } from '../src/day';
import { fold } from '../src/fold';
import { handle } from '../src/handle';
import entry from '../src/index';
import { readTotals } from '../src/public';

/*
 * The daily fold of finished days into the running totals: the totals read the same folded or
 * not, each day goes in once, and a read takes the names and the last 30 days, not every row.
 */

const ORIGIN = 'https://totals.example';
const NOW = new Date('2026-12-13T12:00:00Z');
const daysAfter = (days: number) => new Date(NOW.getTime() + days * DAY_MS);

const report = (counts: Record<string, number>) =>
  new Request(`${ORIGIN}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: '0.1.0', browser: 'firefox', os: 'linux', counts }),
  });

/** What's been folded, by name. */
async function running(): Promise<Record<string, number>> {
  const { results } = await env.TOTALS.prepare('SELECT name, n FROM running').all<{
    name: string;
    n: number;
  }>();
  return Object.fromEntries(results.map(({ name, n }) => [name, n]));
}

/** The database, counting the rows its batches read, as D1 bills them. */
function counting(db: D1Database) {
  let read = 0;
  const counted = {
    prepare: (query: string) => db.prepare(query),
    batch: async (statements: D1PreparedStatement[]) => {
      const results = await db.batch(statements);
      for (const { meta } of results) read += meta.rows_read;
      return results;
    },
  } as unknown as D1Database;
  return { db: counted, read: () => read };
}

beforeEach(async () => {
  await env.TOTALS.batch(
    ['totals', 'running', 'folded'].map((table) => env.TOTALS.prepare(`DELETE FROM ${table}`)),
  );
});

describe('the fold', () => {
  it('leaves the totals as they read, folded or not', async () => {
    await handle(report({ 'fills started: Lever': 4 }), env, daysAfter(-40));
    await handle(report({ 'fills started: Lever': 2, offers: 1 }), env, daysAfter(-1));
    await handle(report({ 'fills started: Lever': 3 }), env, NOW);
    const before = await readTotals(env.TOTALS, NOW);

    await fold(env.TOTALS, NOW);

    expect(await readTotals(env.TOTALS, NOW)).toEqual(before);
    expect(before.total).toMatchObject({ reports: 3, 'fills started: Lever': 9, offers: 1 });
  });

  it('adds each finished day once, however often it runs, and leaves today for later', async () => {
    await handle(report({ 'fills started: Lever': 2 }), env, daysAfter(-1));
    await handle(report({ 'fills started: Lever': 3 }), env, NOW);

    await fold(env.TOTALS, NOW);
    await fold(env.TOTALS, NOW);
    await Promise.all([fold(env.TOTALS, NOW), fold(env.TOTALS, NOW)]);

    expect(await running()).toEqual({
      reports: 1,
      'version: 0.1.0': 1,
      'browser: firefox': 1,
      'os: linux': 1,
      'fills started: Lever': 2,
    });
    expect((await readTotals(env.TOTALS, NOW)).total['fills started: Lever']).toBe(5);
  });

  it('takes the days a missed run left, and none again in a run behind the clock', async () => {
    await handle(report({ offers: 1 }), env, NOW);
    await handle(report({ offers: 2 }), env, daysAfter(1));

    // The 14th's run was missed, so the 15th's takes the 13th and the 14th.
    await fold(env.TOTALS, daysAfter(2));
    expect((await running())['offers']).toBe(3);
    // The 14th's run, late, with the 14th on its clock, adds nothing again.
    await fold(env.TOTALS, daysAfter(1));

    expect((await running())['offers']).toBe(3);
    expect((await readTotals(env.TOTALS, daysAfter(2))).total['offers']).toBe(3);
  });

  it('runs on the Worker’s schedule, with the day it was set for', async () => {
    await handle(report({ offers: 1 }), env, NOW);

    await entry.scheduled(
      createScheduledController({ scheduledTime: daysAfter(1).getTime(), cron: '5 0 * * *' }),
      env,
    );

    expect((await running())['offers']).toBe(1);
  });
});

describe('a read', () => {
  it('takes the names and the last 30 days once folded, not every row since the first report', async () => {
    // A year of days, 60 names each: 21,900 rows.
    await env.TOTALS.prepare(
      `WITH RECURSIVE d(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM d WHERE i < 364),
        k(j) AS (SELECT 0 UNION ALL SELECT j + 1 FROM k WHERE j < 59)
      INSERT INTO totals (day, name, n)
        SELECT date('2026-12-13', '-' || i || ' days'), 'name ' || j, 1 FROM d, k`,
    ).run();
    const unfolded = counting(env.TOTALS);
    const before = await readTotals(unfolded.db, NOW);

    await fold(env.TOTALS, NOW);
    const folded = counting(env.TOTALS);
    const after = await readTotals(folded.db, NOW);

    expect(after).toEqual(before);
    expect(after.total['name 0']).toBe(365);
    expect(unfolded.read()).toBeGreaterThan(21_900);
    // 60 folded names, today's 60 rows, and the 30 days' 1,800.
    expect(folded.read()).toBeLessThan(2_500);
  });
});
